export interface Block {
    name: string;
    '@entity': string;
    header?: (string | number)[];
    rows?: unknown[][];
    items?: Record<string, unknown>[];
}