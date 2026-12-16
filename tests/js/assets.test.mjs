import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

for (const file of ['schema', 'auth', 'validator', 'typescript', 'layout', 'palette', 'history']) {
    const url = new URL(`../../templates/assets/${file}.js`, import.meta.url);
    vm.runInThisContext(readFileSync(url, 'utf8'), url.pathname);
}

const typeScript = (schema, schemas = {}) => schemaToTypeScript('Root', schema, { components: { schemas } });
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });

test('an object becomes an interface with optional and nullable properties', () => {
    assert.equal(
        typeScript({
            type: 'object',
            required: ['id', 'name'],
            properties: {
                id: { type: 'integer' },
                name: { type: 'string', nullable: true },
                active: { type: 'boolean' },
            },
        }),
        'export interface Root {\n  id: number;\n  name: string | null;\n  active?: boolean;\n}\n',
    );
});

for (const [name, schema, expected] of [
    ['enum', { type: 'string', enum: ['New', "it's"] }, '"New" | "it\'s"'],
    ['nullable enum listing null', { type: 'string', nullable: true, enum: ['New', null] }, '"New" | null'],
    ['number enum', { type: 'integer', enum: [1, 2] }, '1 | 2'],
    ['array of a union', { type: 'array', items: { type: 'string', nullable: true } }, '(string | null)[]'],
    ['array without items', { type: 'array' }, 'unknown[]'],
    ['nested array', { type: 'array', items: { type: 'array', items: { type: 'number' } } }, 'number[][]'],
    ['map', { type: 'object', additionalProperties: { type: 'number' } }, 'Record<string, number>'],
    ['free-form object', { type: 'object' }, 'Record<string, unknown>'],
    ['empty properties mean any value', { type: 'object', properties: {} }, 'unknown'],
    ['no type', {}, 'unknown'],
    ['oneOf', { oneOf: [{ type: 'string' }, { type: 'integer' }, { type: 'number' }] }, 'string | number'],
    ['nullable oneOf', { nullable: true, oneOf: [{ type: 'string' }] }, 'string | null'],
    ['array brackets a union inside a single allOf', { type: 'array', items: { allOf: [{ type: 'string', nullable: true }] } }, '(string | null)[]'],
    ['allOf brackets a union', { allOf: [{ oneOf: [{ type: 'string' }, { type: 'number' }] }, { type: 'boolean' }] }, '(string | number) & boolean'],
    ['nullable inline object', { type: 'object', nullable: true, properties: { a: { type: 'string' } } }, '{\n  a?: string;\n} | null'],
    ['object that is also a map', { type: 'object', properties: { a: { type: 'string' } }, additionalProperties: true }, '{\n  a?: string;\n} & Record<string, unknown>'],
]) {
    test(`type: ${name}`, () => assert.equal(typeScript(schema), `export type Root = ${expected};\n`));
}

test('quotes property names that are not identifiers and indents nested objects', () => {
    assert.equal(
        typeScript({ type: 'object', properties: { 'x-id': { type: 'object', required: ['a'], properties: { a: { type: 'string' } } } } }),
        'export interface Root {\n  "x-id"?: {\n    a: string;\n  };\n}\n',
    );
});

test('declares referenced schemas once, recursion included', () => {
    const schemas = {
        Node: { type: 'object', required: ['next'], properties: { next: { nullable: true, allOf: [ref('Node')] }, kind: ref('Kind') } },
        Kind: { type: 'string', enum: ['A'] },
    };

    assert.equal(
        typeScript({ type: 'array', items: { oneOf: [ref('Node'), ref('Kind')] } }, schemas),
        'export type Root = (Node | Kind)[];\n\n'
        + 'export interface Node {\n  next: Node | null;\n  kind?: Kind;\n}\n\n'
        + 'export type Kind = "A";\n',
    );
});

test('a bare reference is declared under its own name', () => {
    assert.equal(typeScript(ref('Kind'), { Kind: { type: 'string' } }), 'export type Kind = string;\n');
});

test('a schema that refers to itself is declared once', () => {
    const schema = { type: 'object', properties: { parent: ref('Root') } };

    assert.equal(typeScript(schema, { Root: schema }), 'export interface Root {\n  parent?: Root;\n}\n');
});

const entries = [
    { name: 'AbstractProduct', text: 'AbstractProduct' },
    { name: 'ProductRequest', text: 'ProductRequest' },
    { name: 'Product', text: 'Product' },
    { name: '/v1/tag', text: 'GET /v1/tag Tags', deprecated: true },
    { name: '/v1/tags', text: 'GET /v1/tags Tags' },
];
const names = (query) => searchApi(query, entries).map(({ name }) => name);

test('search puts the exact name first, then names starting with the query', () => {
    assert.deepEqual(names('product'), ['Product', 'ProductRequest', 'AbstractProduct']);
});

test('search needs every word, in any order and case', () => {
    assert.deepEqual(names('TAG get'), ['/v1/tags', '/v1/tag']);
    assert.deepEqual(names('tag post'), []);
});

test('an empty search finds nothing', () => assert.deepEqual(names('  '), []));

const operation = (id, tags) => ({ getIn: ([, field]) => ({ operationId: id, tags: tags && { toArray: () => tags } })[field] });

for (const [name, tags, expected] of [
    ['one tag', ['Books'], ['Books']],
    ['several tags', ['Orders', 'Books'], ['Orders', 'Books']],
    ['a repeated tag', ['Orders', 'Orders'], ['Orders']],
    ['an empty list', [], ['default']],
    ['no tags', undefined, ['default']],
]) {
    test(`an endpoint is listed under its tags, or under default: ${name}`, () => assert.deepEqual(apiDocTagsOf(operation('a', tags)), expected));
}

test('tags count every endpoint they are on', () => {
    assert.deepEqual(
        countTags([operation('a', ['Books']), operation('b', ['Orders', 'Books']), operation('c', undefined)]),
        [['Books', 2], ['Orders', 1], ['default', 1]],
    );
});

test('differences name changed, added and removed fields by path', () => {
    assert.deepEqual(
        jsonDifferences(
            { id: 1, items: [{ price: '12.00' }], old: null, same: [] },
            { id: 1, items: [{ price: '13.50' }, { price: '1.00' }], same: [] },
        ),
        [
            { path: 'items[0].price', before: '12.00', after: '13.50' },
            { path: 'old', before: null, after: undefined },
            { path: 'items[1].price', before: undefined, after: '1.00' },
        ],
    );
});

test('differences cover a changed root and an emptied list', () => {
    assert.deepEqual(jsonDifferences(1, '1'), [{ path: '', before: 1, after: '1' }]);
    assert.deepEqual(jsonDifferences({ a: [1] }, { a: [] }), [
        { path: 'a[0]', before: 1, after: undefined },
        { path: 'a', before: undefined, after: [] },
    ]);
    assert.deepEqual(jsonDifferences({ a: 1 }, { a: 1 }), []);
});

for (const [name, schema, expected] of [
    ['null type', { type: ['string', 'null'] }, 'string | null'],
    ['several types', { type: ['string', 'integer', 'null'] }, 'string | number | null'],
    ['anyOf with null', { anyOf: [{ type: 'string' }, { type: 'null' }] }, 'string | null'],
    ['const', { const: 'book' }, '"book"'],
    ['any value', true, 'unknown'],
    ['array of a nullable type', { type: 'array', items: { type: ['string', 'null'] } }, '(string | null)[]'],
]) {
    test(`OpenAPI 3.1 type: ${name}`, () => assert.equal(typeScript(schema), `export type Root = ${expected};\n`));
}

const book = {
    type: 'object',
    required: ['title'],
    additionalProperties: false,
    properties: { title: { type: 'string', minLength: 1, maxLength: 5 }, price: { type: 'integer', minimum: 0 }, isbn: { type: 'string', nullable: true } },
};
const differences = (schema, body, schemas = {}) => validateBody(schema, body, { components: { schemas } }).map(({ path, message }) => `${path}: ${message}`);

for (const [name, schema, body, expected] of [
    ['a matching body', book, { title: 'Dune', price: 1, isbn: null }, []],
    ['missing, extra and wrong fields', book, { price: 1.5, pages: 3 }, ['title: is required', 'price: must be an integer, is 1.5', 'pages: is not in the schema']],
    ['length limits', book, { title: '' }, ['title: must have at least 1 character, has 0']],
    ['3.1 null type', { type: ['string', 'null'] }, null, []],
    ['3.1 null type, wrong value', { type: ['string', 'null'] }, 1, [': must be a string, is a number']],
    ['3.1 exclusive limits', { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 10 }, 0, [': must be greater than 0']],
    ['3.1 exclusive maximum', { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 10 }, 10, [': must be less than 10']],
    ['anyOf', { anyOf: [{ type: 'string' }, { type: 'integer' }] }, true, [': must be a string or an integer, is a boolean']],
    ['discriminator without a mapping', { oneOf: [book], discriminator: { propertyName: 'kind' } }, { title: 'Dune' }, []],
]) {
    test(`body check: ${name}`, () => assert.deepEqual(differences(schema, body), expected));
}

test('body check: a discriminator maps to a schema name or a reference', () => {
    const schemas = { Book: book };
    for (const target of ['Book', '#/components/schemas/Book']) {
        const schema = { oneOf: [ref('Book')], discriminator: { propertyName: 'title', mapping: { Dune: target } } };
        assert.deepEqual(differences(schema, { title: 'Dune' }, schemas), []);
        assert.deepEqual(differences(schema, { title: 'Emma' }, schemas), ['title: must be one of: Dune']);
    }
});

const day = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(Date.now() - days * day).toISOString();
const operations = { 'GET /v1/books': { type: 'updated', changes: [] } };

for (const [name, changes, isShown] of [
    ['a fresh file', { generatedAt: daysAgo(1), since: daysAgo(8), operations }, true],
    ['a file older than a week', { generatedAt: daysAgo(8), since: daysAgo(15), operations }, false],
    ['a file that covers a month', { generatedAt: daysAgo(20), since: daysAgo(50), operations }, true],
    ['a file without a start date', { generatedAt: daysAgo(1), since: null, operations }, true],
    ['no file', null, false],
]) {
    test(`change markers: ${name}`, () => assert.equal(undefined !== apiDocChanges(changes).changeOf('get', '/v1/books'), isShown));
}
