import {Buffer} from 'node:buffer';
import {ParseStream} from './stream.js';
import XmlParser from '../lib/index.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import url from 'node:url';

const __filename = url.fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

test('version', t => {
  t.assert.equal(XmlParser.XML_ExpatVersion(), 'expat_2.11.0');
});

test('parse', t => {
  const p = new XmlParser();
  const ps = new ParseStream(p);
  p.parse(`<?xml version="1.0" standalone="yes"?>
<?xml-stylesheet href="mystyle.css" type="text/css"?>
<!DOCTYPE author [
  <!ENTITY js "EcmaScript">
  <!ENTITY logo SYSTEM "images/logo.gif" NDATA gif>
  <!NOTATION jpeg PUBLIC "JPG 1.0">
]>
<x:foo a="b" xmlns:x="urn:f">
  <!--ack-->
  <a>bar</a>
  <b></b>
  <boo/>
  <coo><![CDATA[< & >]]></coo>
  <baz xmlns="urn:f" x:c="no">&js;</baz>
</x:foo>`);

  t.assert.deepEqual(p.triple('foo'), {local: 'foo'});
  t.assert.deepEqual(p.triple('urn:f|foo|x'), {ns: 'urn:f', local: 'foo', prefix: 'x'});
  t.assert.deepEqual(p.triple('urn:f|foo'), {ns: 'urn:f', local: 'foo'});
  t.assert.snapshot(ps.events);

  p.destroy();
});

test('tdt', t => {
  const p = new XmlParser();
  const ps = new ParseStream(p);
  p.parse(`<!DOCTYPE TVSCHEDULE [
  <!ELEMENT TVSCHEDULE (CHANNEL+)>
  <!ELEMENT CHANNEL (#PCDATA)>
  <!ATTLIST TVSCHEDULE NAME CDATA #REQUIRED>
  <!ATTLIST CHANNEL CHAN (t|f) "t">
]>
<TVSCHEDULE><CHANNEL/></TVSCHEDULE>`);
  p.destroy();

  t.assert.snapshot(ps.events);
});

test('error', t => {
  const p = new XmlParser({
    base: 'file:///fixtures/external.xml',
  });
  t.assert.throws(() => p.parse('>>'));
  p.destroy();
  t.assert.throws(() => p.parse('<foo/>'));
  t.assert.throws(() => p.reset());

  const q = new XmlParser(null, XmlParser.NO_NAMESPACES);
  t.assert.deepEqual(q.triple('foo|bar|baz'), {local: 'foo|bar|baz'});
  q.destroy();
});

test('chunks', t => {
  const p = new XmlParser();
  const ps = new ParseStream(p);
  p.parse('<fo', 0);
  p.parse('o/>');
  t.assert.deepEqual(ps.events, [
    ['startElement', 'foo', {}],
    ['endElement', 'foo'],
  ]);
});

test('no namespaces', t => {
  const p = new XmlParser(null, XmlParser.NO_NAMESPACES);
  const ps = new ParseStream(p);
  p.parse(Buffer.from('<foo xmlns='), 0);

  /** @type {Buffer|Uint8ClampedArray|Uint8Array} */
  let chunk = Buffer.from('"urn:bar">');
  chunk = new Uint8Array(chunk, 0, chunk.length);
  p.parse(chunk, 0);
  chunk = Buffer.from('<b:boo xmlns:b="urn:b"/></foo>');
  chunk = new Uint8ClampedArray(chunk, 0, chunk.length);
  p.parse(chunk, 1);
  t.assert.deepEqual(ps.events, [
    ['startElement', 'foo', {xmlns: 'urn:bar'}],
    ['startElement', 'b:boo', {'xmlns:b': 'urn:b'}],
    ['endElement', 'b:boo'],
    ['endElement', 'foo'],
  ]);
});

test('input types', t => {
  const p = new XmlParser();
  // @ts-ignore
  t.assert.throws(() => p.parse(null));
  // @ts-ignore
  t.assert.throws(() => p.parse({}));
});

test('encoding', t => {
  const p = new XmlParser('UTF-16');
  const ps = new ParseStream(p);
  p.parse(Buffer.from('<foo/>', 'utf16le'));
  t.assert.deepEqual(ps.events, [
    ['startElement', 'foo', {}],
    ['endElement', 'foo'],
  ]);
  p.destroy();
  const q = new XmlParser('unknown');
  t.assert.equal(q.encoding, 'utf8');
  q.destroy();
});

test('separator', t => {
  t.assert.throws(() => new XmlParser(null, Symbol('wrong')));
  const p = new XmlParser(null, ',');
  const ps = new ParseStream(p);
  p.parse('<f:g xmlns:f="foo"/>');
  t.assert.deepEqual(ps.events, [
    ['startNamespaceDecl', 'f', 'foo'],
    ['startElement', 'foo,g,f', {}],
    ['endElement', 'foo,g,f'],
    ['endNamespaceDecl', 'f'],
  ]);
  p.destroy();
});

test('base', async t => {
  const basePath = path.join(__dirname, 'fixtures', 'external.xml');
  const external = await fs.readFile(basePath);
  const address = await fs.readFile(path.join(__dirname, 'fixtures', 'address.dtd'));

  // Fake up some URLs so that the real fully-qualified pathname doesn't
  // end up in the snapshot
  let p = new XmlParser({
    base: 'file:///fixtures/external.xml',
    systemEntity(base, sysId, _pubId) {
      t.assert.equal(sysId, 'address.dtd');
      return {
        base: new URL(sysId, base).toString(),
        data: address,
      };
    },
  });
  let ps = new ParseStream(p);
  p.parse(external);

  p.destroy();
  t.assert.snapshot(ps.events);

  t.assert.throws(() => new XmlParser({base: {foo: 1}}));

  p = new XmlParser({
    expandInternalEntities: false,
  });
  ps = new ParseStream(p);
  p.parse(external);
  p.destroy();
  t.assert.snapshot(ps.events);

  p = new XmlParser({systemEntity: 1});
  ps = new ParseStream(p);
  p.parse(external);
  p.destroy();
  t.assert.snapshot(ps.events);

  p = new XmlParser({systemEntity() {
    // Dummy
  }});
  const {parser} = p;
  p.on('comment', () => (p.parser = null));
  t.assert.throws(() => p.parse(external));
  p.parser = parser;
  p.destroy();

  p = new XmlParser({systemEntity() {
    throw new Error('Intentional error');
  }});
  let er = null;
  p.on('error', e => (er = e));
  t.assert.throws(() => p.parse(external));
  p.destroy();
  t.assert.ok(er);

  const eepc = XmlParser.XML_ExternalEntityParserCreate;
  XmlParser.XML_ExternalEntityParserCreate = () => null;
  p = new XmlParser({
    base: 'file:///fixtures/external.xml',
    systemEntity(base, sysId, _pubId) {
      t.assert.equal(sysId, 'address.dtd');
      return {
        base: new URL(sysId, base).toString(),
        data: address,
      };
    },
  });
  t.assert.throws(() => p.parse(external));
  p.destroy();
  XmlParser.XML_ExternalEntityParserCreate = eepc;

  const badPath = path.join(__dirname, 'fixtures', 'badExternal.xml');
  const bad = await fs.readFile(badPath);
  const badDTD = await fs.readFile(path.join(__dirname, 'fixtures', 'bad.dtd'));

  const q = new XmlParser({
    base: 'file:///fixtures/bad.xml',
    systemEntity(base, sysId, _pubId) {
      t.assert.equal(sysId, 'bad.dtd');
      return {
        base: new URL(sysId, base).toString(),
        data: badDTD,
      };
    },
  });
  t.assert.throws(() => q.parse(bad));
  q.destroy();
});

test('stop parser', t => {
  const p = new XmlParser();
  const ps = new ParseStream(p);
  p.on('startElement', () => p.stop());
  t.assert.throws(() => p.parse('<foo><bar/></foo>'));
  p.destroy();
  t.assert.snapshot(ps.events);
  t.assert.throws(() => p.stop());

  const q = new XmlParser();
  t.assert.throws(() => q.stop());
});

test('double destroy', t => {
  const p = new XmlParser();
  const ps = new ParseStream(p);
  t.assert.ok(p.destroy());
  t.assert.ok(!p.destroy());
  t.assert.equal(ps.events.length, 2);
  t.assert.deepEqual(ps.events, [
    ['destroy', true],
    ['destroy', false],
  ]);
});

test('XML_SetBase', t => {
  // Simulate out of memory for SetBase.
  const sb = XmlParser.XML_SetBase;
  XmlParser.XML_SetBase = () => 0;
  t.assert.throws(() => new XmlParser({base: 'foo'}));
  XmlParser.XML_SetBase = sb;
});
