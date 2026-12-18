import { JSONArray } from '@org-quicko/core';

export interface Block {
    name: string;
    '@entity': string;
    header?: (string | number)[];
    rows?: JSONArray;
    items?: JSONArray;
}