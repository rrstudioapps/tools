// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_CHARS, baseUrl, constraints, curlCommand, deref, example, findRefs, groupByTag, lookupRef, namedSchemas,
  operationDetail, operations, parseSpec, pretty, schemaRows, searchOperations, servers, shellQuote, typeLabel, type Spec,
} from './openapi-viewer';

const load = (text: string): Spec => {
  const r = parseSpec(text);
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.spec;
};

const YAML = `
openapi: 3.1.0
info: { title: Negozio, version: "1.0" }
servers:
  - url: https://{env}.example.com/v1
    variables: { env: { default: api } }
tags: [{ name: pet, description: Animali }]
security: [{ bearer: [] }]
paths:
  /pets/{id}:
    parameters:
      - { name: id, in: path, required: true, schema: { type: integer } }
    get:
      tags: [pet]
      summary: Leggi
      parameters:
        - { name: q, in: query, required: true, schema: { type: string, default: "a b" } }
        - { name: opt, in: query, schema: { type: string } }
      responses:
        "200":
          description: ok
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Pet" }
    post:
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/Pet" }
      responses: { "204": { description: fatto } }
components:
  securitySchemes: { bearer: { type: http, scheme: bearer } }
  schemas:
    Pet:
      type: object
      required: [name]
      properties:
        id: { type: integer, readOnly: true }
        name: { type: string, example: "L'uovo" }
        born: { type: [string, "null"], format: date }
        parent: { $ref: "#/components/schemas/Pet" }
        friends: { type: array, items: { $ref: "#/components/schemas/Pet" } }
`;

const SWAGGER = JSON.stringify({
  swagger: '2.0',
  info: { title: 'S', version: '2' },
  host: 'petstore.swagger.io',
  basePath: '/v2',
  schemes: ['https'],
  consumes: ['application/json'],
  securityDefinitions: { key: { type: 'apiKey', in: 'header', name: 'api_key' }, b: { type: 'basic' } },
  paths: {
    '/pet': {
      post: {
        security: [{ key: [] }],
        parameters: [{ in: 'body', name: 'body', required: true, schema: { $ref: '#/definitions/Pet' } }],
        responses: { '405': { description: 'no' } },
      },
    },
    '/upload': {
      post: {
        security: [{ b: [] }],
        parameters: [
          { in: 'formData', name: 'note', type: 'string', required: true, default: '@/etc/passwd' },
          { in: 'formData', name: 'file', type: 'file' },
        ],
        responses: { default: { description: 'd', schema: { type: 'array', items: { type: 'string' } } } },
      },
    },
  },
  definitions: { Pet: { type: 'object', properties: { name: { type: 'string' } } } },
});

describe('openapi-viewer: lettura', () => {
  it('riconosce OpenAPI 3 in YAML e Swagger 2 in JSON', () => {
    expect(load(YAML).version).toBe('3.1.0');
    expect(load(SWAGGER).swagger).toBe(true);
    expect(load('swagger: 2.0\npaths: {}').version).toBe('2.0');
  });
  it('segnala gli errori', () => {
    expect(parseSpec('  ')).toEqual({ ok: false, error: { code: 'empty' } });
    expect(parseSpec('x'.repeat(MAX_CHARS + 1))).toEqual({ ok: false, error: { code: 'tooBig' } });
    expect(parseSpec('a: 1')).toEqual({ ok: false, error: { code: 'notSpec' } });
    expect(parseSpec('[1]')).toEqual({ ok: false, error: { code: 'notSpec' } });
    const bad = parseSpec('{"openapi": }');
    expect(bad.ok === false && bad.error.code).toBe('syntax');
  });
  it('legge un documento grande', () => {
    const paths: Record<string, unknown> = {};
    for (let i = 0; i < 1500; i++) paths[`/r${i}`] = { get: { responses: { '200': { description: 'ok' } } } };
    const spec = load(JSON.stringify({ openapi: '3.0.3', paths }));
    expect(operations(spec).list).toHaveLength(1500);
  });
});

describe('openapi-viewer: riferimenti', () => {
  const doc = { a: { 'b/c~d': { x: 1 } }, l: [{ y: 2 }], loop: { $ref: '#/loop' } };
  it('puntatore JSON con gli escape della RFC 6901', () => {
    expect(lookupRef(doc, '#/a/b~1c~0d')).toEqual({ x: 1 });
    expect(lookupRef(doc, '#/l/0')).toEqual({ y: 2 });
    expect(lookupRef(doc, '#/constructor/prototype')).toBeUndefined();
    expect(lookupRef(doc, '#/__proto__')).toBeUndefined();
  });
  it('ferma cicli, remoti e mancanti', () => {
    expect(deref(doc, doc.loop).problem).toBe('circular');
    expect(deref(doc, { $ref: 'https://x.test/a.yaml#/A' }).problem).toBe('remote');
    expect(deref(doc, { $ref: '#/no' }).problem).toBe('missing');
    expect(findRefs({ a: [{ $ref: './b.json' }, { $ref: '#/no' }] })).toEqual({ remote: ['./b.json'], missing: ['#/no'] });
  });
  it('__proto__ resta una chiave normale', () => {
    const spec = load('{"openapi":"3.0.0","paths":{},"components":{"schemas":{"__proto__":{"type":"object","properties":{"__proto__":{"type":"string"}}}}}}');
    const [s] = namedSchemas(spec);
    expect(s.name).toBe('__proto__');
    expect(schemaRows(spec.doc, { $ref: s.ref }).rows.map((r) => r.name)).toEqual(['', '__proto__']);
    expect(pretty(example(spec.doc, { $ref: s.ref }))).toContain('"__proto__": "string"');
    expect(({} as Record<string, unknown>)['type']).toBeUndefined();
  });
});

describe('openapi-viewer: schemi ricorsivi', () => {
  const spec = load(YAML);
  const ref = { $ref: '#/components/schemas/Pet' };
  it('segna la ricorsione senza cicli infiniti', () => {
    const { rows, truncated } = schemaRows(spec.doc, ref);
    expect(truncated).toBe(false);
    expect(rows.map((r) => [r.name, r.type, r.note])).toEqual([
      ['', 'Pet', ''], ['id', 'integer', ''], ['name', 'string', ''], ['born', 'string (date) | null', ''],
      ['parent', 'Pet', 'circular'], ['friends', 'Pet[]', ''], ['', 'Pet', 'circular'],
    ]);
    expect(rows[2].required).toBe(true);
  });
  it('esempio senza la parte ricorsiva; readOnly fuori dalle richieste', () => {
    expect(example(spec.doc, ref, 'request')).toEqual({ name: "L'uovo", born: '2024-01-01', friends: [] });
    expect(example(spec.doc, ref)).toHaveProperty('id', 0);
  });
  it('alias YAML circolari e schemi a espansione esponenziale hanno un tetto', () => {
    const cyclic: Record<string, unknown> = { type: 'object' };
    cyclic['properties'] = { self: cyclic };
    expect(schemaRows({}, cyclic).rows.at(-1)?.note).toBe('circular');
    expect(example({}, cyclic)).toEqual({});
    const defs: Record<string, unknown> = {};
    for (let i = 0; i < 40; i++) {
      const next = { $ref: `#/d/s${i + 1}` };
      defs[`s${i}`] = i % 2 ? { allOf: [next, next] } : { type: 'object', properties: { a: next, b: next } };
    }
    defs['s40'] = { type: 'string' };
    const started = Date.now();
    expect(schemaRows({ d: defs }, { $ref: '#/d/s0' }).rows.length).toBeLessThanOrEqual(300);
    example({ d: defs }, { $ref: '#/d/s0' });
    expect(Date.now() - started).toBeLessThan(2000);
  });
  it('tipi composti e vincoli', () => {
    expect(typeLabel({}, { oneOf: [{ $ref: '#/a/Cat' }, { type: 'null' }] })).toBe('Cat | null');
    expect(typeLabel({}, { type: 'string', nullable: true })).toBe('string | null');
    expect(constraints({ enum: ['a', 'b'], maxLength: 3 })).toBe('enum: "a", "b" · maxLength: 3');
  });
});

describe('openapi-viewer: operazioni', () => {
  const spec = load(YAML);
  const list = operations(spec).list;
  it('raggruppa per tag e cerca', () => {
    expect(groupByTag(spec, list).map((g) => [g.tag, g.operations.map((o) => o.method)])).toEqual([['pet', ['GET']], ['', ['POST']]]);
    expect(searchOperations(list, 'leggi GET')).toHaveLength(1);
    expect(searchOperations(list, 'niente')).toHaveLength(0);
  });
  it('unisce i parametri di percorso e operazione', () => {
    const d = operationDetail(spec, list[0]);
    expect(d.params.map((p) => p.name)).toEqual(['id', 'q', 'opt']);
    expect(d.responses[0].bodies[0].mime).toBe('application/json');
  });
  it('curl con segnaposto per i segreti', () => {
    expect(servers(spec)).toEqual(['https://api.example.com/v1']);
    expect(curlCommand(spec, list[0], operationDetail(spec, list[0]), servers(spec)[0])).toBe(
      "curl 'https://api.example.com/v1/pets/<id>?q=a%20b' \\\n  -H 'Authorization: Bearer <TOKEN>'",
    );
    const post = curlCommand(spec, list[1], operationDetail(spec, list[1]), '');
    expect(post).toContain("curl -X POST 'https://example.com/pets/<id>'");
    expect(post).not.toContain('Authorization');
    expect(post).toContain("\"name\": \"L'\\''uovo\"");
  });
  it('Swagger 2: corpo, formData, file e chiavi', () => {
    const s = load(SWAGGER);
    const [pet, up] = operations(s).list;
    expect(curlCommand(s, pet, operationDetail(s, pet), servers(s)[0])).toBe(
      "curl -X POST 'https://petstore.swagger.io/v2/pet' \\\n  -H 'api_key: <API_KEY>' \\\n  -H 'Content-Type: application/json' \\\n  --data-raw '{\n  \"name\": \"string\"\n}'",
    );
    const d = operationDetail(s, up);
    expect(d.params).toEqual([]);
    expect(d.body?.bodies[0].mime).toBe('multipart/form-data');
    const curl = curlCommand(s, up, d, servers(s)[0]);
    expect(curl).toContain("-u '<USER>:<PASSWORD>'");
    expect(curl).toContain("--form-string 'note=@/etc/passwd'");
    expect(curl).toContain("-F 'file=@FILE'");
  });
  it('indirizzi non http e apici', () => {
    expect(baseUrl('file:///etc/passwd')).toBe('https://example.com');
    expect(baseUrl('/api/')).toBe('https://example.com/api');
    expect(baseUrl('//evil.test')).toBe('https://example.com');
    expect(shellQuote("a'; rm -rf /")).toBe("'a'\\''; rm -rf /'");
  });
});
