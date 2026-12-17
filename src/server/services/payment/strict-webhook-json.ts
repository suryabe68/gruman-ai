import "server-only";

const MAX_DEPTH = 32;
const MAX_NODES = 20_000;
const MAX_TEXT_LENGTH = 256 * 1024;

export class StrictWebhookJsonError extends Error {
    readonly code = "WEBHOOK_JSON_INVALID";

    constructor() {
        super("Invalid webhook JSON");
        this.name = "StrictWebhookJsonError";
    }
}

export function parseStrictWebhookJson(
    text: string
): unknown {

    let position = 0;
    let nodes = 0;

    function fail(): never {
        throw new StrictWebhookJsonError();
    }

    if (
        typeof text !== "string" ||
        text.length === 0 ||
        text.length > MAX_TEXT_LENGTH
    ) {
        fail();
    }

    function whitespace(): void {
        while (
            position < text.length &&
            (
                text[position] === " " ||
                text[position] === "\n" ||
                text[position] === "\r" ||
                text[position] === "\t"
            )
        ) {
            position++;
        }
    }

    function readString(): string {

        if (text[position] !== '"') {
            fail();
        }

        const start = position++;

        while (position < text.length) {

            const character = text[position++];

            if (character === "\\") {

                if (position >= text.length) {
                    fail();
                }

                position++;
                continue;
            }

            if (character === '"') {

                try {

                    const value: unknown = JSON.parse(
                        text.slice(start, position)
                    );

                    if (typeof value !== "string") {
                        fail();
                    }

                    return value;

                } catch {
                    fail();
                }
            }
        }

        return fail();
    }

    function readNumber(): number {

        const start = position;

        if (text[position] === "-") {
            position++;
        }

        while (
            position < text.length &&
            text[position] >= "0" &&
            text[position] <= "9"
        ) {
            position++;
        }

        const token = text.slice(start, position);

        // Deliberately accept only canonical safe integers.
        // Decimal and exponent notation remain unsupported.

        if (
            !/^-?(?:0|[1-9][0-9]{0,15})(?![\s\S])/
                .test(token) ||
            token === "-0"
        ) {
            fail();
        }

        const next = text[position];

        if (
            next === "." ||
            next === "e" ||
            next === "E"
        ) {
            fail();
        }

        const exact = BigInt(token);

       if (
    exact > BigInt("9007199254740991") ||
    exact < BigInt("-9007199254740991")
) {
    fail();
}

        return Number(exact);
    }

    function readValue(depth: number): unknown {

        nodes++;

        if (
            depth > MAX_DEPTH ||
            nodes > MAX_NODES
        ) {
            fail();
        }

        whitespace();

        const character = text[position];

        if (character === '"') {
            return readString();
        }

        if (character === "{") {

            position++;

            const object: Record<string, unknown> =
                Object.create(null);

            const keys = new Set<string>();

            whitespace();

            if (text[position] === "}") {
                position++;
                return object;
            }

            while (true) {

                whitespace();

                const key = readString();

                if (
                    keys.has(key) ||
                    key === "__proto__" ||
                    key === "constructor" ||
                    key === "prototype"
                ) {
                    fail();
                }

                keys.add(key);

                whitespace();

                if (text[position++] !== ":") {
                    fail();
                }

                object[key] = readValue(depth + 1);

                whitespace();

                const separator = text[position++];

                if (separator === "}") {
                    return object;
                }

                if (separator !== ",") {
                    fail();
                }
            }
        }

        if (character === "[") {

            position++;

            const array: unknown[] = [];

            whitespace();

            if (text[position] === "]") {
                position++;
                return array;
            }

            while (true) {

                array.push(readValue(depth + 1));

                whitespace();

                const separator = text[position++];

                if (separator === "]") {
                    return array;
                }

                if (separator !== ",") {
                    fail();
                }
            }
        }

        if (text.startsWith("true", position)) {
            position += 4;
            return true;
        }

        if (text.startsWith("false", position)) {
            position += 5;
            return false;
        }

        if (text.startsWith("null", position)) {
            position += 4;
            return null;
        }

        if (
            character === "-" ||
            (
                character !== undefined &&
                character >= "0" &&
                character <= "9"
            )
        ) {
            return readNumber();
        }

        return fail();
    }

    const result = readValue(0);

    whitespace();

    if (position !== text.length) {
        fail();
    }

    return result;
}