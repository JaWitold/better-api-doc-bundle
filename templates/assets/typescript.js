function schemaToTypeScript(rootName, rootSchema, openApi) {
    const declared = new Set();
    const pending = [];
    const primitives = { boolean: 'boolean', integer: 'number', number: 'number', string: 'string' };

    const union = (types) => [...new Set(types)].join(' | ');
    const bracketed = (type, when) => when ? `(${type})` : type;

    const reference = (ref) => {
        const name = ref.split('/').pop();
        if (!declared.has(name)) {
            declared.add(name);
            pending.push([name, openApi.components.schemas[name]]);
        }

        return name;
    };

    const hasProperties = (schema) => Object.keys(schema.properties ?? {}).length > 0;
    const isUnion = (source) => {
        const schema = apiDocSchema(source);
        const options = schema.oneOf ?? schema.anyOf ?? schema.allOf ?? [];

        return schema.nullable || schema.enum?.length > 1
            || (1 === options.length ? isUnion(options[0]) : options !== schema.allOf && options.length > 1);
    };

    const body = (schema, indent) => {
        const required = new Set(schema.required ?? []);
        const lines = Object.entries(schema.properties).map(([key, property]) => {
            const name = /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);

            return `${indent}  ${name}${required.has(key) ? '' : '?'}: ${typeOf(property, `${indent}  `)};\n`;
        });

        return `{\n${lines.join('')}${indent}}`;
    };

    const objectType = (schema, indent) => {
        const { properties, additionalProperties: extra } = schema;
        if (properties && !hasProperties(schema) && !extra) {
            return 'unknown';
        }

        const map = `Record<string, ${'object' === typeof extra ? typeOf(extra, indent) : 'unknown'}>`;
        if (!hasProperties(schema)) {
            return map;
        }

        return extra ? `${body(schema, indent)} & ${map}` : body(schema, indent);
    };

    const plainType = (schema, indent) => {
        if (schema.$ref) {
            return reference(schema.$ref);
        }
        if (schema.enum) {
            return union(schema.enum.map((value) => JSON.stringify(value)));
        }
        if (schema.oneOf ?? schema.anyOf) {
            return union((schema.oneOf ?? schema.anyOf).map((option) => typeOf(option, indent)));
        }
        if (schema.allOf) {
            const parts = schema.allOf.map((part) => bracketed(typeOf(part, indent), schema.allOf.length > 1 && isUnion(part)));

            return [...parts, ...(hasProperties(schema) ? [body(schema, indent)] : [])].join(' & ');
        }
        if ('array' === schema.type) {
            const items = schema.items ?? {};
            const type = typeOf(items, indent);

            return `${bracketed(type, isUnion(items) || type.includes(' & '))}[]`;
        }
        if ('object' === schema.type || schema.properties) {
            return objectType(schema, indent);
        }

        return primitives[schema.type] ?? 'unknown';
    };

    const typeOf = (source, indent) => {
        const schema = apiDocSchema(source);
        const type = plainType(schema, indent);

        return schema.nullable && !schema.enum?.includes(null) ? `${type} | null` : type;
    };

    const declare = (name, source) => {
        const schema = apiDocSchema(source);
        const isInterface = hasProperties(schema) && !schema.nullable && !schema.additionalProperties
            && !schema.allOf && !schema.oneOf && !schema.anyOf;

        return isInterface
            ? `export interface ${name} ${body(schema, '')}\n`
            : `export type ${name} = ${typeOf(schema, '')};\n`;
    };

    if (rootSchema.$ref) {
        reference(rootSchema.$ref);
    } else {
        declared.add(rootName);
        pending.push([rootName, rootSchema]);
    }

    const declarations = [];
    while (pending.length) {
        declarations.push(declare(...pending.shift()));
    }

    return declarations.join('\n');
}
