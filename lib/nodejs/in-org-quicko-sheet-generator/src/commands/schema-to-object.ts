#!/usr/bin/env node
/* eslint-disable no-console */

import { Command } from 'commander';
import * as fs from 'fs';
import path from 'path';
import { ObjectGeneratorUtil } from '../utils';

// Configure CLI command
const schemaToObjectProgram = new Command();

schemaToObjectProgram
    .name('schema-to-objects')
    .alias('s2o')
    .description('Generate zod beans and util classes from JSON schema file or directory')
    .version('1.0.0')
    .requiredOption('-i, --input <path>', 'Input schema file or directory')
    .requiredOption('-o, --output <path>', 'Output directory for generated TypeScript files')
    .action((options) => {
        const input = path.resolve(options.input);
        const output = path.resolve(options.output);
        try {
            if (fs.statSync(input).isDirectory()) {
                ObjectGeneratorUtil.generateDirectory(input, output);
            } else {
                ObjectGeneratorUtil.generate(JSON.parse(fs.readFileSync(input, "utf8")), output);
            }
        } catch (error) {
            console.error(`Generation failed for ${input}: ${error instanceof Error ? error.message : error}`);
            process.exitCode = 1;
        }
    });

schemaToObjectProgram.parse(process.argv);
