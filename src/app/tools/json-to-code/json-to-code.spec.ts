// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { LANGS, MAX_DEPTH, MAX_INPUT, jsonToCode, singularize, splitWords, toCamel, toPascal, toSnake, type Lang, type Options } from './json-to-code';

const gen = (json: string, lang: Lang, extra: Partial<Options> = {}): string => {
  const r = jsonToCode(json, { lang, ...extra });
  if (!r.ok) throw new Error('errore ' + r.error);
  return r.code;
};

const USER = '{"id":42,"user-name":"ada","active":true,"score":1.5,"manager":null,"tags":["a","b"],"orders":[{"id":1,"total":9.5,"coupon":"S"},{"id":2,"total":20,"coupon":null,"note":"x"}]}';

describe('json-to-code: nomi', () => {
  it('parole e maiuscole/minuscole', () => {
    expect(splitWords('userName')).toEqual(['user', 'Name']);
    expect(splitWords('HTTPCode')).toEqual(['HTTP', 'Code']);
    expect(toPascal('user_name')).toBe('UserName');
    expect(toCamel('user-name')).toBe('userName');
    expect(toSnake('userName')).toBe('user_name');
  });
  it('chiavi senza lettere o che iniziano con una cifra', () => {
    expect(toCamel('$$$')).toBe('field');
    expect(toSnake('1st place')).toBe('field_1st_place');
    expect(toPascal('')).toBe('Field');
  });
  it('singolare', () => {
    expect(singularize('Orders')).toBe('Order');
    expect(singularize('Categories')).toBe('Category');
    expect(singularize('Data')).toBe('DataItem');
  });
});

describe('json-to-code: errori e limiti', () => {
  it('vuoto, sintassi, scalare, troppo grande, troppo profondo', () => {
    expect(jsonToCode('  ')).toEqual({ ok: false, error: 'empty' });
    expect(jsonToCode('{a:1}')).toMatchObject({ ok: false, error: 'syntax' });
    expect(jsonToCode('42')).toEqual({ ok: false, error: 'scalarRoot' });
    expect(jsonToCode('null')).toEqual({ ok: false, error: 'scalarRoot' });
    expect(jsonToCode('"x"')).toEqual({ ok: false, error: 'scalarRoot' });
    expect(jsonToCode('x'.repeat(MAX_INPUT + 1))).toEqual({ ok: false, error: 'tooBig' });
    const deep = '['.repeat(MAX_DEPTH + 5) + ']'.repeat(MAX_DEPTH + 5);
    expect(jsonToCode(deep)).toEqual({ ok: false, error: 'tooDeep' });
  });
  it('BOM iniziale ignorato', () => {
    expect(jsonToCode('﻿{"a":1}').ok).toBe(true);
  });
});

describe('json-to-code: Go', () => {
  const code = gen(USER, 'go');
  it('struct con tag json, annidamento e array di oggetti', () => {
    expect(code).toContain('type Root struct {');
    expect(code).toMatch(/UserName\s+string\s+`json:"user-name"`/);
    expect(code).toMatch(/Tags\s+\[\]string\s+`json:"tags"`/);
    expect(code).toMatch(/Orders\s+\[\]Order\s+`json:"orders"`/);
    expect(code).toContain('type Order struct {');
  });
  it('interi, decimali, null e campi opzionali', () => {
    expect(code).toMatch(/Id\s+int\s+`json:"id"`/);
    expect(code).toMatch(/Score\s+float64/);
    expect(code).toMatch(/Manager\s+any\s+`json:"manager"`/);
    expect(code).toMatch(/Coupon\s+\*string\s+`json:"coupon"`/);
    expect(code).toMatch(/Note\s+\*string\s+`json:"note,omitempty"`/);
  });
  it('interi grandi in int64 e unione di int e decimali in float64', () => {
    expect(gen('{"big":3000000000}', 'go')).toMatch(/Big\s+int64/);
    expect(gen('{"v":[1,2.5]}', 'go')).toMatch(/V\s+\[\]float64/);
    expect(gen('{"v":[1,"a"]}', 'go')).toMatch(/V\s+\[\]any/);
  });
  it('tag con virgolette e apice inverso nella chiave', () => {
    expect(gen('{"a\\"b":1}', 'go')).toContain('`json:"a\\"b"`');
    expect(gen('{"a`b":1}', 'go')).toContain('"json:\\"a`b\\""');
  });
});

describe('json-to-code: Python', () => {
  it('dataclass: import, campi obbligatori prima, rinomina con commento', () => {
    const code = gen('{"from":1,"a":"x","opt":null,"class":true}', 'python-dataclass');
    expect(code).toContain('from __future__ import annotations');
    expect(code).toContain('from dataclasses import dataclass');
    expect(code).toContain('from typing import Any');
    expect(code).toContain('@dataclass\nclass Root:');
    expect(code).toContain('from_: int  # JSON: "from"');
    expect(code).toContain('class_: bool  # JSON: "class"');
    expect(code.indexOf('a: str')).toBeLessThan(code.indexOf('opt:'));
    expect(code).toContain('opt: Any');
  });
  it('dataclass: le classi figlie vengono prima di quelle che le usano e i default stanno in fondo', () => {
    const code = gen(USER, 'python-dataclass');
    expect(code.indexOf('class Order:')).toBeLessThan(code.indexOf('class Root:'));
    expect(code).toContain('    coupon: Optional[str] = None');
    expect(code).toContain('    orders: list[Order]');
    expect(code).toContain('user_name: str  # JSON: "user-name"');
  });
  it('TypedDict: sintassi a classe, NotRequired per i campi assenti, Optional per null', () => {
    const code = gen('{"id":1,"items":[{"a":1,"b":null},{"a":2,"c":"x"}]}', 'python-typeddict');
    expect(code).toContain('from typing import Any, NotRequired, TypedDict');
    expect(code).toContain('class Root(TypedDict):\n    id: int\n    items: list[Item]');
    expect(code).toContain('class Item(TypedDict):');
    expect(code).toContain('    b: NotRequired[Any]');
    expect(gen('{"xs":[{"o":"a"},{"o":null}]}', 'python-typeddict')).toContain('o: Optional[str]');
    expect(code).toContain('    c: NotRequired[str]');
    expect(code.indexOf('class Item')).toBeLessThan(code.indexOf('class Root'));
  });
  it('TypedDict: chiavi non valide usano la sintassi funzionale con la chiave originale', () => {
    const code = gen('{"user-name":"a","from":1}', 'python-typeddict');
    expect(code).toContain('Root = TypedDict("Root", {');
    expect(code).toContain('"user-name": str,');
    expect(code).toContain('"from": int,');
  });
  it('radice array: alias dopo la classe', () => {
    const code = gen('[{"a":1}]', 'python-dataclass');
    expect(code.indexOf('class RootItem')).toBeLessThan(code.indexOf('Root = list[RootItem]'));
  });
});

describe('json-to-code: Java', () => {
  it('record con @JsonProperty per i nomi rinominati e tipi boxed per i nullable', () => {
    const code = gen(USER, 'java-record');
    expect(code).toContain('import com.fasterxml.jackson.annotation.JsonProperty;');
    expect(code).toContain('import java.util.List;');
    expect(code).toContain('record Root(');
    expect(code).toContain('@JsonProperty("user-name") String userName');
    expect(code).toContain('List<Order> orders');
    expect(code).toContain('int id');
    expect(code).toContain('double score');
    expect(code).toContain('boolean active');
    expect(code).toContain(') {}');
  });
  it('record: tipo boxed se manca in alcuni elementi', () => {
    expect(gen('{"a":[{"n":1},{}]}', 'java-record')).toContain('Integer n');
    expect(gen('{"a":[1,2]}', 'java-record')).toContain('List<Integer> a');
  });
  it('classe con campi pubblici e parola riservata rinominata', () => {
    const code = gen('{"class":1,"new-id":2.5,"list":[true],"m":{}}', 'java-class');
    expect(code).toContain('class Root {');
    expect(code).toContain('    @JsonProperty("class")\n    public int classValue;');
    expect(code).toContain('    @JsonProperty("new-id")\n    public double newId;');
    expect(code).toContain('public List<Boolean> list;');
    expect(code).toContain('public Map<String, Object> m;');
    expect(code).toContain('import java.util.Map;');
  });
});

describe('json-to-code: Kotlin', () => {
  it('data class serializzabile con SerialName e default null', () => {
    const code = gen(USER, 'kotlin');
    expect(code).toContain('import kotlinx.serialization.Serializable');
    expect(code).toContain('import kotlinx.serialization.SerialName');
    expect(code).toContain('@Serializable\ndata class Root(');
    expect(code).toContain('@SerialName("user-name") val userName: String,');
    expect(code).toContain('val orders: List<Order>,');
    expect(code).toContain('val coupon: String? = null,');
    expect(code).toContain('val note: String? = null,');
    expect(code).toContain('val score: Double,');
  });
  it('parole riservate, dollaro nella chiave, interi lunghi e radice array', () => {
    const code = gen('[{"in":1,"$ref":3000000000}]', 'kotlin');
    expect(code).toContain('@SerialName("in") val inValue: Int,');
    expect(code).toContain('@SerialName("\\$ref") val ref: Long,');
    expect(code).toContain('typealias Root = List<RootItem>');
  });
});

describe('json-to-code: C#', () => {
  it('classe con proprietà e JsonPropertyName', () => {
    const code = gen(USER, 'csharp');
    expect(code).toContain('using System.Collections.Generic;');
    expect(code).toContain('using System.Text.Json.Serialization;');
    expect(code).toContain('public class Root\n{');
    expect(code).toContain('[JsonPropertyName("user-name")]\n    public string UserName { get; set; }');
    expect(code).toContain('public List<Order> Orders { get; set; }');
    expect(code).toContain('public string? Coupon { get; set; }');
    expect(code).toContain('public double Score { get; set; }');
  });
  it('proprietà con lo stesso nome della classe', () => {
    expect(gen('{"root":1}', 'csharp')).toContain('public int RootValue { get; set; }');
  });
});

describe('json-to-code: Rust', () => {
  it('struct con serde, rename e Option', () => {
    const code = gen(USER, 'rust');
    expect(code).toContain('use serde::{Deserialize, Serialize};');
    expect(code).toContain('#[derive(Debug, Serialize, Deserialize)]\npub struct Root {');
    expect(code).toContain('#[serde(rename = "user-name")]\n    pub user_name: String,');
    expect(code).toContain('pub orders: Vec<Order>,');
    expect(code).toContain('pub coupon: Option<String>,');
    expect(code).toContain('pub manager: serde_json::Value,');
    expect(code).toContain('pub id: i32,');
  });
  it('parole riservate, camelCase e radice array', () => {
    const code = gen('[{"type":"a","userId":1,"self":2}]', 'rust');
    expect(code).toContain('#[serde(rename = "type")]\n    pub type_: String,');
    expect(code).toContain('#[serde(rename = "userId")]\n    pub user_id: i32,');
    expect(code).toContain('#[serde(rename = "self")]\n    pub self_: i32,');
    expect(code).toContain('pub type Root = Vec<RootItem>;');
  });
});

describe('json-to-code: inferenza comune a tutti i linguaggi', () => {
  it.each(LANGS)('%s: nome radice configurabile e PascalCase', (lang) => {
    const code = gen('{"a":1}', lang, { rootName: 'my user-data' });
    expect(code).toContain('MyUserData');
  });
  it.each(LANGS)('%s: oggetti eterogenei in un array si fondono con i campi dell\'altro opzionali', (lang) => {
    const code = gen('{"xs":[{"a":1},{"b":"x"}]}', lang);
    expect(code).toMatch(/\ba\b/);
    expect(code).toMatch(/\bA\b|\ba\b/);
    expect(code).toMatch(/\bb\b|\bB\b/);
  });
  it.each(LANGS)('%s: forme diverse con lo stesso nome prendono il suffisso 2', (lang) => {
    const code = gen('{"a":{"item":{"x":1}},"b":{"item":{"y":1}}}', lang);
    expect(code).toContain('Item2');
  });
  it.each(LANGS)('%s: forma identica con lo stesso nome riusa il tipo', (lang) => {
    const code = gen('{"a":{"p":{"x":1}},"b":{"p":{"x":2}}}', lang);
    expect(code).not.toContain('P2');
  });
  it.each(LANGS)('%s: nomi di tipo riservati ricevono il suffisso Type', (lang) => {
    const code = gen('{"list":{"x":1},"optional":{"x":1},"string":{"x":1},"value":{"x":1},"object":{"x":1}}', lang);
    const reserved = { go: null, 'python-dataclass': 'OptionalType', 'python-typeddict': 'OptionalType', 'java-record': 'ListType', 'java-class': 'ListType', kotlin: 'ListType', csharp: 'ListType', rust: 'ValueType' }[lang];
    if (reserved) expect(code).toContain(reserved);
  });
  it.each(LANGS)('%s: opzionale spento lascia i campi obbligatori', (lang) => {
    const on = gen('{"xs":[{"a":1,"b":2},{"a":3}]}', lang);
    const off = gen('{"xs":[{"a":1,"b":2},{"a":3}]}', lang, { optional: false });
    if (lang === 'java-record' || lang === 'java-class') {
      expect(on).toContain('Integer b');
      expect(off).not.toContain('Integer b');
    } else expect(off).not.toBe(on);
  });
  it.each(LANGS)('%s: campi con nomi uguali dopo la trasformazione non collidono', (lang) => {
    if (lang === 'python-typeddict') return;
    const code = gen('{"user_name":1,"user-name":2}', lang);
    expect(code).toMatch(/[uU]ser_?[nN]ame2/);
  });
  it('conta le dichiarazioni', () => {
    const r = jsonToCode(USER, { lang: 'go' });
    expect(r.ok && r.declarations).toBe(2);
    const a = jsonToCode('[{"a":1}]', { lang: 'rust' });
    expect(a.ok && a.declarations).toBe(2);
  });
});
