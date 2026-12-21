export interface Block {
    name: string;
    '@entity': string;
    header?: string[];
    rows?: unknown[][];
    items?: Record<string, unknown>[];
}