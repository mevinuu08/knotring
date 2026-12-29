#!/usr/bin/env node
import { main } from '../src/desktop/cli.js';
main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
