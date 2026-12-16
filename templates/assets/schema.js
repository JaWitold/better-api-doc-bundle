/** Rewrites what OpenAPI 3.1 spells differently (null types, const, numeric exclusive limits, booleans) to its 3.0 form. */
function apiDocSchema(schema) {
    if ('object' !== typeof schema || null === schema) {
        return {};
    }

    const { const: constant, exclusiveMinimum, exclusiveMaximum, ...result } = schema;
    if (undefined !== constant) {
        result.enum = [constant];
    }
    if ('number' === typeof exclusiveMinimum) {
        Object.assign(result, { minimum: exclusiveMinimum, exclusiveMinimum: true });
    } else if (undefined !== exclusiveMinimum) {
        result.exclusiveMinimum = exclusiveMinimum;
    }
    if ('number' === typeof exclusiveMaximum) {
        Object.assign(result, { maximum: exclusiveMaximum, exclusiveMaximum: true });
    } else if (undefined !== exclusiveMaximum) {
        result.exclusiveMaximum = exclusiveMaximum;
    }

    if (Array.isArray(schema.type)) {
        const types = schema.type.filter((type) => 'null' !== type);
        result.nullable = types.length < schema.type.length || undefined;
        if (types.length > 1) {
            const { nullable, type, ...rest } = result;

            return { nullable, oneOf: types.map((option) => ({ ...rest, type: option })) };
        }
        result.type = types[0];
    }

    const options = schema.oneOf ?? schema.anyOf;
    if (options) {
        delete result.anyOf;
        result.oneOf = options.filter((option) => 'null' !== option.type);
        result.nullable = schema.nullable || result.oneOf.length < options.length || undefined;
    }

    return result;
}
