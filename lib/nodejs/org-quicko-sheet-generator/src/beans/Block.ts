import type { JSONArray } from '@org-quicko/core/types';

export interface Block {
    name: string;
    '@entity': string;
    header?: string[];
    rows?: JSONArray;
    items?: JSONArray;
}