/**
 * 本地打包：生成标准 VSIX（zip + extension.vsixmanifest + [Content_Types].xml）。
 * 不依赖 vsce 的发布链，适合离线 / 受限环境。产物与 `vsce package` 结构一致。
 */
const fs = require('fs');
const path = require('path');
const { createZip } = require('./zip.cjs');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const nls = JSON.parse(fs.readFileSync(path.join(root, 'package.nls.json'), 'utf8'));

const nlsValue = (v) =>
  typeof v === 'string' && v.startsWith('%') && v.endsWith('%')
    ? (nls[v.slice(1, -1)] ?? v)
    : v;

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const files = [
  'package.json',
  'package.nls.json',
  'package.nls.zh-cn.json',
  'README.md',
  'CHANGELOG.md',
  'LICENSE',
  'THIRD-PARTY-NOTICES.md',
  'licenses/@huggingface/tokenizers/LICENSE',
  'dist/extension.js',
  'media/tokenizer.json',
  'media/tokenizer_config.json',
  'media/panel.js',
  'media/icon.png',
];

const build = path.join(root, '.vsix-build');
fs.rmSync(build, { recursive: true, force: true });
for (const d of ['extension/dist', 'extension/media']) {
  fs.mkdirSync(path.join(build, d), { recursive: true });
}
for (const f of files) {
  const src = path.join(root, f);
  if (!fs.existsSync(src)) throw new Error(`缺少待打包文件：${f}`);
  const dest = path.join(build, 'extension', f);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

const contentTypes = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="json" ContentType="application/json"/>
  <Default Extension="js" ContentType="application/javascript"/>
  <Default Extension="md" ContentType="text/markdown"/>
  <Default Extension="xml" ContentType="text/xml"/>
  <Default Extension="vsixmanifest" ContentType="text/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="" ContentType="text/plain"/>
  <Override PartName="/extension/LICENSE" ContentType="text/plain"/>
  <Override PartName="/extension/THIRD-PARTY-NOTICES.md" ContentType="text/markdown"/>
</Types>
`;

const repo = pkg.repository?.url ?? '';
const bugs = pkg.bugs?.url ?? '';
const homepage = pkg.homepage ?? repo;
const tags = (pkg.keywords ?? []).join(',');
const categories = (pkg.categories ?? []).join(',');
const description = nlsValue(pkg.description);
const displayName = nlsValue(pkg.displayName);
// 清单里出现的 package.nls.<locale>.json 决定 LocalizedLanguages，避免手写值与实际文件不符
const localizedLanguages = fs.readdirSync(root)
  .filter((f) => /^package\.nls\.[a-z][a-z0-9-]*\.json$/i.test(f))
  .map((f) => f.slice('package.nls.'.length, -'.json'.length).toLowerCase())
  .join(',');
// 对齐 vsce IconProcessor：package.json 声明 icon 时，文件必须随包，且写进 manifest 的 <Icon> 与 Icons.Default Asset
const iconRel = typeof pkg.icon === 'string' ? pkg.icon.replace(/\\/g, '/').replace(/^\/+/, '') : '';
const iconVsix = iconRel ? `extension/${iconRel}` : '';
if (iconRel && !files.includes(iconRel)) throw new Error(`指定的图标未纳入打包清单：${iconRel}`);

const manifest = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${esc(pkg.name)}" Version="${esc(pkg.version)}" Publisher="${esc(pkg.publisher)}"/>
    <DisplayName>${esc(displayName)}</DisplayName>
    <Description xml:space="preserve">${esc(description)}</Description>
    <Tags>${esc(tags)}</Tags>
    <Categories>${esc(categories)}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="${esc(pkg.engines.vscode)}"/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.LocalizedLanguages" Value="${esc(localizedLanguages)}"/>
      <Property Id="Microsoft.VisualStudio.Code.PreRelease" Value="false"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="${esc(repo)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Getstarted" Value=""/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Repository" Value="${esc(repo)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Homepage" Value="${esc(homepage)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Bugs" Value="${esc(bugs)}"/>
    </Properties>
    <License>extension/LICENSE</License>
    ${iconVsix ? `<Icon>${esc(iconVsix)}</Icon>` : ''}
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>
  </Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.Changelog" Path="extension/CHANGELOG.md" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE" Addressable="true"/>
    ${iconVsix ? `<Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="${esc(iconVsix)}" Addressable="true"/>` : ''}
  </Assets>
</PackageManifest>
`;

fs.writeFileSync(path.join(build, '[Content_Types].xml'), contentTypes, 'utf8');
fs.writeFileSync(path.join(build, 'extension.vsixmanifest'), manifest, 'utf8');

const out = path.join(root, `${pkg.name}-${pkg.version}.vsix`);
fs.rmSync(out, { force: true });
createZip(build, out); // 纯 Node：不依赖系统 zip（Windows PowerShell / CMD 可用）
fs.rmSync(build, { recursive: true, force: true });

console.log(`已生成 ${path.basename(out)} (${(fs.statSync(out).size / 1024 / 1024).toFixed(2)} MB)`);
