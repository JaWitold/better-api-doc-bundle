function validateBody(rootSchema, body, openApi) {
    const articles = { array: 'an array', boolean: 'a boolean', integer: 'an integer', number: 'a number', object: 'an object', string: 'a string' };
    const formats = {
        date: [(value) => {
            const date = new Date(`${value}T00:00:00Z`);

            return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
        }, 'must be a date like 2026-01-31'],
        uuid: [(value) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value), 'must be a UUID'],
    };

    const typeOf = (value) => {
        if (null === value) {
            return 'null';
        }

        return Array.isArray(value) ? 'array' : typeof value;
    };
    const describe = (value) => articles[typeOf(value)] ?? 'null';
    const amount = (count, noun) => `${count} ${noun}${1 === count ? '' : 's'}`;
    const hasType = (value, type) => {
        if ('integer' === type) {
            return Number.isInteger(value);
        }

        return type === typeOf(value);
    };

    const resolve = (source) => {
        const schema = apiDocSchema(source);
        if (schema.$ref) {
            return resolve(schema.$ref.slice(2).split('/').reduce((node, key) => node[key], openApi));
        }

        return (schema.allOf ?? []).map(resolve).reduce((merged, part) => ({
            ...part,
            ...merged,
            properties: { ...part.properties, ...merged.properties },
            required: [...(part.required ?? []), ...(merged.required ?? [])],
        }), schema);
    };

    const checkOneOf = (schema, value, path) => {
        const tag = schema.discriminator?.propertyName;
        const mapping = schema.discriminator?.mapping;
        if (tag && mapping && 'object' === typeOf(value)) {
            const target = Object.hasOwn(mapping, value[tag]) ? mapping[value[tag]] : null;

            return target
                ? check({ $ref: target.startsWith('#/') ? target : `#/components/schemas/${target}` }, value, path)
                : [{ path: path ? `${path}.${tag}` : tag, message: `must be one of: ${Object.keys(mapping).join(', ')}` }];
        }

        const options = schema.oneOf.map(resolve);
        const results = options.map((option) => check(option, value, path));
        if (results.some((errors) => !errors.length)) {
            return [];
        }

        const sameType = results.filter((errors, index) => hasType(value, options[index].type));
        if (sameType.length) {
            return sameType.reduce((best, errors) => errors.length < best.length ? errors : best);
        }

        const types = [...new Set(options.map(({ type }) => articles[type] ?? 'an object'))];

        return [{ path, message: `must be ${types.join(' or ')}, is ${describe(value)}` }];
    };

    const checkObject = (schema, value, path) => {
        const properties = schema.properties ?? {};
        const extra = schema.additionalProperties;
        const at = (key) => path ? `${path}.${key}` : key;

        return [
            ...new Set(schema.required ?? []),
        ].filter((key) => !Object.hasOwn(value, key)).map((key) => ({ path: at(key), message: 'is required' })).concat(
            Object.entries(value).flatMap(([key, item]) => {
                if (Object.hasOwn(properties, key)) {
                    return check(properties[key], item, at(key));
                }
                if ('object' === typeof extra) {
                    return check(extra, item, at(key));
                }

                return true === extra || !schema.properties ? [] : [{ path: at(key), message: 'is not in the schema' }];
            }),
        );
    };

    const checkArray = (schema, value, path) => {
        const errors = [];
        if (value.length < schema.minItems) {
            errors.push({ path, message: `must have at least ${amount(schema.minItems, 'item')}, has ${value.length}` });
        }
        if (value.length > schema.maxItems) {
            errors.push({ path, message: `must have at most ${amount(schema.maxItems, 'item')}, has ${value.length}` });
        }

        return errors.concat(value.flatMap((item, index) => check(schema.items ?? {}, item, `${path}[${index}]`)));
    };

    const checkString = (schema, value, path) => {
        const length = [...value].length;
        const [matchesFormat, formatMessage] = formats[schema.format] ?? [() => true];
        const errors = [];
        if (length < schema.minLength) {
            errors.push({ path, message: `must have at least ${amount(schema.minLength, 'character')}, has ${length}` });
        }
        if (length > schema.maxLength) {
            errors.push({ path, message: `must have at most ${amount(schema.maxLength, 'character')}, has ${length}` });
        }
        if (schema.pattern && !new RegExp(`^(?:${schema.pattern})$`, 'u').test(value)) {
            errors.push({ path, message: `must match ${schema.pattern}` });
        }
        if (!matchesFormat(value)) {
            errors.push({ path, message: formatMessage });
        }

        return errors;
    };

    const checkNumber = ({ minimum, maximum, exclusiveMinimum, exclusiveMaximum }, value, path) => {
        if (exclusiveMinimum && value <= minimum) {
            return [{ path, message: `must be greater than ${minimum}` }];
        }
        if (value < minimum) {
            return [{ path, message: `must be at least ${minimum}` }];
        }
        if (exclusiveMaximum && value >= maximum) {
            return [{ path, message: `must be less than ${maximum}` }];
        }

        return value > maximum ? [{ path, message: `must be at most ${maximum}` }] : [];
    };

    const check = (unresolved, value, path) => {
        const schema = resolve(unresolved);
        const documentsAnyValue = schema.properties && !Object.keys(schema.properties).length && !schema.additionalProperties;
        if (documentsAnyValue || (null === value && schema.nullable)) {
            return [];
        }
        if (schema.oneOf) {
            return checkOneOf(schema, value, path);
        }
        if (schema.type && !hasType(value, schema.type)) {
            return [{ path, message: `must be ${articles[schema.type]}, is ${'integer' === schema.type && 'number' === typeof value ? value : describe(value)}` }];
        }
        if (schema.enum && !schema.enum.includes(value)) {
            return [{ path, message: `must be one of: ${schema.enum.join(', ')}` }];
        }

        return { array: checkArray, number: checkNumber, object: checkObject, string: checkString }[typeOf(value)]?.(schema, value, path) ?? [];
    };

    return check(rootSchema, body, '');
}
