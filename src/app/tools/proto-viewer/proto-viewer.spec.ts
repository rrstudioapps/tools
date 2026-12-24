// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { jsonSkeleton, lowerCamel, parseProto, searchDefinitions, MAX_INPUT } from './proto-viewer';

const P3 = `syntax = "proto3";
package shop.v1;
import "google/protobuf/timestamp.proto";
option go_package = "x/y";

// Un ordine
message Order {
  reserved 2, 9 to 11;
  reserved "old";
  int64 id = 1; // identificativo
  repeated Item items = 3;
  map<string, int32> stock_by_shop = 4;
  oneof payment {
    string card_token = 5;
    bool cash = 6;
  }
  Status status = 7;
  google.protobuf.Timestamp created_at = 8;
  Order parent = 12 [deprecated = true];
  string custom = 13 [json_name = "CUSTOM", (my.rule) = { min: 1, tags: ["a"] }];
  message Item { uint64 sku = 1; bytes raw = 2; double price = 3; }
  enum Status { STATUS_UNSPECIFIED = 0; PAID = 1; }
}
service Orders {
  option deprecated = false;
  /* Legge un ordine. */
  rpc Get(Order) returns (Order);
  rpc Watch(stream Order) returns (stream .shop.v1.Order) { option (http) = { get: "/x" }; }
}`;

const codes = (src: string): string[] => parseProto(src).issues.map((i) => i.code);
const p3 = (body: string): string => `syntax = "proto3";\n${body}`;
const p2 = (body: string): string => `syntax = "proto2";\n${body}`;

describe('analisi', () => {
  const file = parseProto(P3);
  const order = file.definitions[0];
  it('legge package, import, messaggi, enum, servizi senza problemi', () => {
    expect(file.issues).toEqual([]);
    expect([file.syntax, file.package, file.imports]).toEqual(['proto3', 'shop.v1', ['google/protobuf/timestamp.proto']]);
    expect(file.definitions.map((d) => `${d.kind} ${d.name}`)).toEqual(['message Order', 'message Order.Item', 'enum Order.Status', 'service Orders']);
  });
  it('campi, oneof, map, riservati, commenti e opzioni', () => {
    expect(order.comment).toBe('Un ordine');
    expect(order.reserved).toEqual([{ from: 2, to: 2 }, { from: 9, to: 11 }]);
    expect(order.reservedNames).toEqual(['old']);
    expect(order.fields[0]).toMatchObject({ name: 'id', number: 1, type: 'int64', comment: 'identificativo' });
    expect(order.fields[2]).toMatchObject({ keyType: 'string', type: 'int32' });
    expect(order.fields[3].oneof).toBe('payment');
    expect(order.fields.find((f) => f.name === 'parent')?.options).toBe('deprecated = true');
  });
  it('servizi con stream', () => {
    const rpcs = file.definitions[3].rpcs;
    expect(rpcs[0]).toMatchObject({ name: 'Get', comment: 'Legge un ordine.', clientStream: false });
    expect(rpcs[1]).toMatchObject({ clientStream: true, serverStream: true, response: '.shop.v1.Order' });
  });
  it('proto2 con group, extensions, extend e default', () => {
    const f = parseProto(p2('message A { required int32 x = 1 [default = -5]; optional group Res = 2 { optional string u = 3; } extensions 100 to max; }\nextend A { optional int32 y = 100; }'));
    expect(f.issues).toEqual([]);
    expect(f.definitions.map((d) => d.name)).toEqual(['A', 'A.Res', 'A']);
    expect(f.definitions[0].fields[1]).toMatchObject({ name: 'res', type: 'A.Res' });
    expect(f.definitions[0].extensions).toEqual([{ from: 100, to: 536870911 }]);
  });
  it('parole chiave usate come nomi', () => {
    const f = parseProto(p3('message message { int32 message = 1; string option_x = 2; }\nenum E { option = 0; reserved = 1; }'));
    expect(f.issues).toEqual([]);
    expect(f.definitions[1].values.map((v) => v.name)).toEqual(['option', 'reserved']);
  });
});

describe('controlli', () => {
  it('numeri doppi, riservati, 19000-19999 e fuori intervallo', () => {
    expect(codes(p3('message A { int32 a = 1; int32 b = 1; }'))).toEqual(['dupNumber']);
    expect(codes(p3('message A { int32 a = 1; oneof o { int32 b = 1; } }'))).toEqual(['dupNumber']);
    expect(codes(p3('message A { reserved 5 to 7; reserved "z"; int32 a = 6; int32 z = 1; }'))).toEqual(['reservedNumber', 'reservedName']);
    expect(codes(p3('message A { int32 a = 19000; int32 b = 19999; int32 c = 20000; }'))).toEqual(['implNumber', 'implNumber']);
    expect(codes(p3('message A { int32 a = 0; int32 b = 536870912; }'))).toEqual(['numberRange', 'numberRange']);
    expect(codes(p3('message A { int32 a = 0x10; int32 b = 020; }'))).toEqual(['dupNumber']);
  });
  it('enum', () => {
    expect(codes(p3('enum E { A = 1; }'))).toEqual(['enumZero']);
    expect(codes(p2('enum E { A = 1; }'))).toEqual([]);
    expect(codes(p3('enum E { A = 0; B = 0; }'))).toEqual(['enumDupValue']);
    expect(codes(p3('enum E { option allow_alias = true; A = 0; B = 0; }'))).toEqual([]);
    expect(codes(p3('enum E { A = 0; }\nenum F { A = 0; }'))).toEqual(['enumDupName']);
    expect(codes(p3('enum E {}'))).toEqual(['enumEmpty']);
  });
  it('regole di proto2 e proto3', () => {
    expect(codes(p3('message A { required int32 a = 1; }'))).toEqual(['requiredProto3']);
    expect(codes(p3('message A { int32 a = 1 [default = 2]; }'))).toEqual(['defaultProto3']);
    expect(codes(p2('message A { int32 a = 1; }'))).toEqual(['noLabel']);
    expect(codes(p3('message A { map<float, int32> m = 1; }'))).toEqual(['mapKey']);
    expect(codes(p3('message A { oneof o { repeated int32 a = 1; } }'))).toEqual(['oneofLabel']);
    expect(codes(p3('message A { Boh b = 1; }'))).toEqual(['unknownType']);
    expect(codes(p3('message A {}\nmessage A {}'))).toEqual(['dupType']);
    expect(codes('message A {}')).toEqual(['noSyntax']);
    expect(codes('edition = "2023";\nmessage A { reserved foo; }')).toEqual(['editions']);
  });
  it('errori di sintassi con la riga, limiti', () => {
    expect(parseProto(p3('message A {\n  int32 a 1;\n}')).issues).toEqual([{ code: 'syntax', level: 'error', line: 3, name: '1' }]);
    expect(codes('message A {')).toEqual(['syntax']);
    expect(codes('/* aperto')).toEqual(['syntax']);
    expect(codes('syntax = "proto4";')).toEqual(['syntax']);
    expect(codes(' '.repeat(MAX_INPUT + 1))).toEqual(['tooBig']);
    expect(codes('message A {'.repeat(100))).toEqual(['tooDeep']);
    expect(codes('message A { option a = ' + '{'.repeat(1000))).toEqual(['syntax']);
  });
});

describe('scheletro JSON', () => {
  it('lowerCamelCase come protoc', () => {
    expect(lowerCamel('stock_by_shop')).toBe('stockByShop');
    expect(lowerCamel('FOO_bar')).toBe('FOOBar');
    expect(lowerCamel('a_1_b')).toBe('a1B');
  });
  it('int64 come stringa, primo valore di enum, primo campo dei oneof, ricorsione fermata', () => {
    expect(JSON.parse(jsonSkeleton(parseProto(P3), 'Order'))).toEqual({
      id: '0',
      items: [{ sku: '0', raw: '', price: 0 }],
      stockByShop: { key: 0 },
      cardToken: '',
      status: 'STATUS_UNSPECIFIED',
      createdAt: '1970-01-01T00:00:00Z',
      parent: {},
      CUSTOM: '',
    });
    expect(jsonSkeleton(parseProto(P3), 'Orders')).toBe('');
  });
  it('non esplode con tanti campi annidati', () => {
    const msg = (i: number): string => `message M${i} { ${Array.from({ length: 50 }, (_, j) => `M${i + 1} f${j} = ${j + 1};`).join(' ')} }`;
    const src = p3([0, 1, 2, 3, 4, 5, 6].map(msg).join('\n') + '\nmessage M7 {}');
    expect(jsonSkeleton(parseProto(src), 'M0').length).toBeLessThan(200_000);
  });
});

describe('ricerca', () => {
  it('per nome, campo, numero e commento', () => {
    const { definitions } = parseProto(P3);
    expect(searchDefinitions(definitions, 'watch').map((d) => d.name)).toEqual(['Orders']);
    expect(searchDefinitions(definitions, 'sku').map((d) => d.name)).toEqual(['Order.Item']);
    expect(searchDefinitions(definitions, '12').map((d) => d.name)).toEqual(['Order']);
    expect(searchDefinitions(definitions, 'identificativo')).toHaveLength(1);
    expect(searchDefinitions(definitions, ' ')).toHaveLength(4);
  });
});
