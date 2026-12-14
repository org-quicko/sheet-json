#!/usr/bin/env node
/* eslint-disable no-console */

import { Command } from 'commander';
import * as fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { ZodObjectGeneratorUtil } from '../utils';

const require = createRequire(import.meta.url);
const pkg = require('../../package.json');

/**
 * Generates the zod beans of one schema file into a folder.
 */
function generate(inputFile: string, outputDir: string): void {
    try {
        ZodObjectGeneratorUtil.generate(JSON.parse(fs.readFileSync(inputFile, 'utf-8')), outputDir);
        console.log(`Zod beans generated for ${inputFile} in ${outputDir}`);
    } catch (error) {
        console.error(`Failed to generate zod beans for ${inputFile}: ${(error as Error).message}`);
        process.exitCode = 1;
    }
}

/**
 * Generates the zod beans of each schema file in a folder and its subfolders. The output keeps the subfolders.
 */
function generateAll(inputDir: string, outputDir: string): void {
    for (const entry of fs.readdirSync(inputDir, { withFileTypes: true })) {
        const fullPath = path.join(inputDir, entry.name);
        if (entry.isDirectory()) {
            generateAll(fullPath, path.join(outputDir, entry.name));
        } else if (entry.name.endsWith('.json')) {
            generate(fullPath, outputDir);
        }
    }
}

new Command()
    .name('schema-to-objects')
    .alias('s2o')
    .description('Generate zod beans for @org-quicko/sheet from a workbook JSON Schema file or folder')
    .version(pkg.version)
    .requiredOption('-i, --input <path>', 'Input schema file or folder')
    .requiredOption('-o, --output <path>', 'Output folder for the generated TypeScript files')
    .action((options: { input: string; output: string }) => {
        const inputPath = path.resolve(options.input);
        const outputDir = path.resolve(options.output);
        if (!fs.existsSync(inputPath)) {
            console.error(`Input path ${inputPath} does not exist`);
            process.exitCode = 1;
            return;
        }
        if (fs.statSync(inputPath).isDirectory()) {
            generateAll(inputPath, outputDir);
        } else {
            generate(inputPath, outputDir);
        }
    })
    .parse(process.argv);
