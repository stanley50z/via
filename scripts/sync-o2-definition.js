const {readFileSync, writeFileSync} = require('node:fs');
const {keyboardDefinitionV3ToVIADefinitionV3} = require('@the-via/reader');

// Convert the firmware release asset to the same format as VIA's manual import.
const source = readFileSync(process.argv[2]);
const definition = keyboardDefinitionV3ToVIADefinitionV3(JSON.parse(source));
if (definition.vendorProductId !== 1330839554) {
  throw new Error('The release definition is for a different keyboard');
}
writeFileSync('definitions/o2/via.json', source);
writeFileSync('public/definitions/v3/1330839554.json', JSON.stringify(definition, null, 2) + '\n');
