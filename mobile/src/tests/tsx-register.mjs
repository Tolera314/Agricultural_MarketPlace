import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

register(new URL('./tsx-hooks.mjs', import.meta.url), pathToFileURL('./'));
