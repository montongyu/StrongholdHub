const assert = require('node:assert/strict');
const {latestPreview} = require('../dist/hub/version');
const entry = n => ({tag_name:'hub-preview-'+n,draft:false,assets:
  ['StrongholdHub-Setup-x64.exe','SHA256SUMS.txt'].map(name=>({name,state:'uploaded',size:42}))});
assert.equal(latestPreview([entry(2),entry(12),entry(4)]),12);
assert.equal(latestPreview([null,{...entry(4),draft:true},entry('5/other'),entry('3.1')]),null);
assert.equal(latestPreview([entry(3),{...entry(4),assets:entry(4).assets.slice(0,1)}]),3);
const failed = entry(6);
failed.assets[0].state = 'starter';
assert.equal(latestPreview([failed]),null);
assert.equal(latestPreview({message:'rate limited'}),null);
console.log('PASS release metadata, preview order, drafts and incomplete downloads');
