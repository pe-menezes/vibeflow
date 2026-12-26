// who-reads answers "who uses this file?" in any language. Code uses a file by its path, or its
// name with the extension; by an import, which most languages write without the extension; and,
// where a file is used without being named, by what it declares. The first two are a reader
// ("reads"). What the script cannot settle is a "maybe". And where it finds no use at all, it
// shows the lines that only have the name of the file, instead of a plain "nobody".

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { runScript, withSandbox } from './loop-helpers.mjs';

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Writes the files, asks who reads <target> and gives the exit code with the paths under each mark.
function ask(files, target) {
  return withSandbox((box) => {
    for (const [path, text] of Object.entries(files)) box.write(path, text);
    box.git('add', '-A');
    const result = runScript('who-reads.mjs', [box.repo, target], box.env());
    const marked = (mark) => [...result.stdout.matchAll(new RegExp(`^ {2}${mark} (.+?):\\d+:`, 'gm'))].map((match) => match[1]);
    return { status: result.status, reads: marked('reads'), maybe: marked('maybe'), words: marked('word '), out: result.out };
  });
}

// ---------------------------------------------- an import that leaves the extension out

// [case, target, the file that uses it, what that file says]
const IMPORTS = [
  ['Python, from the module', 'app/billing/ledger.py', 'app/screen.py', 'from app.billing.ledger import total\n'],
  ['Python, from the package', 'app/billing/ledger.py', 'app/screen.py', 'from app.billing import ledger, taxes\n'],
  ['Python, over several lines', 'app/billing/ledger.py', 'app/screen.py', 'from app.billing import (\n    invoices,\n    ledger,\n    taxes,\n)\n'],
  ['Python, over lines with the first name on the first one', 'app/billing/ledger.py', 'app/screen.py', 'from app.billing import (invoices,\n                         ledger, taxes)\n'],
  ['Python, over lines with a backslash', 'app/billing/ledger.py', 'app/screen.py', 'from app.billing import invoices, \\\n    ledger\n'],
  ['Python, over lines with a bracket in a comment', 'app/billing/ledger.py', 'app/screen.py', 'from app.billing import (\n    invoices,  # 1) first\n    ledger,\n)\n'],
  ['Python, a folder with an accent', 'app/cobrança/razão.py', 'app/tela.py', 'from app.cobrança.razão import total\n'],
  ['Python, relative', 'app/billing/ledger.py', 'app/billing/report.py', 'from .ledger import total\n'],
  ['Python, relative from the package', 'app/billing/ledger.py', 'app/billing/report.py', 'from . import ledger\n'],
  ['Python, a package outside any other', 'tools/ledger_tools/__init__.py', 'tests/test_tools.py', 'from ledger_tools import cli\n'],
  ['Python, plain import', 'app/billing/ledger.py', 'tests/test_ledger.py', 'import app.billing.ledger as subject\n'],
  ['TypeScript, same folder', 'src/billing/ledger.ts', 'src/billing/report.ts', "import { total } from './ledger';\n"],
  ['TypeScript, another folder', 'src/billing/ledger.ts', 'tests/ledger.test.ts', "import { total } from '../src/billing/ledger'\n"],
  ['TypeScript, over several lines', 'src/billing/ledger.ts', 'src/app.ts', "import {\n  total,\n  taxes,\n} from './billing/ledger'\n"],
  ['TypeScript, the output extension', 'src/billing/ledger.ts', 'src/app.ts', "import { total } from './billing/ledger.js'\n"],
  ['TypeScript, a path alias', 'src/billing/ledger.ts', 'src/app.ts', "import { total } from '@/billing/ledger'\n"],
  ['TypeScript, the root alias, with the tests beside', 'src/utils.ts', 'src/app.ts', "import { cn } from '@/utils'\n", { 'tests/utils.ts': 'export const fake = 1\n' }],
  ['TypeScript, the root alias in a monorepo', 'apps/web/src/env.ts', 'apps/web/src/app.ts', "import { env } from '~/env'\n", { 'apps/docs/src/env.ts': 'export const env = 1\n' }],
  ['TypeScript, a package of the monorepo', 'packages/shared/src/utils.ts', 'apps/web/src/page.ts', "import * as utils from '@acme/shared/utils'\n", { 'packages/shared/package.json': '{ "name": "@acme/shared" }\n' }],
  ['TypeScript, the file a package opens with', 'packages/ui/src/index.ts', 'apps/web/src/page.tsx', "import { Button } from '@acme/ui'\n", { 'packages/ui/package.json': '{ "name": "@acme/ui", "main": "dist/main.js" }\n' }],
  ['TypeScript, one platform of a component', 'src/Button.ios.tsx', 'src/app.tsx', "import Button from './Button'\n"],
  ['TypeScript, a folder with a space', 'src/my views/ledger.ts', 'src/app.ts', "import { total } from './my views/ledger'\n"],
  ['TypeScript, an alias of a folder', 'src/billing/ledger.ts', 'src/app.ts', "import { total } from '@billing/ledger'\n"],
  ['TypeScript, the root alias on demand', 'src/ledger.ts', 'src/pages/screen.ts', "const load = () => import('@/ledger')\n"],
  ['TypeScript, a folder with brackets', 'src/app/(shop)/[id]/[...rest]/page.tsx', 'tests/page.test.ts', "import Page from '@/app/(shop)/[id]/[...rest]/page'\n"],
  ['TypeScript, re-export', 'src/billing/ledger.ts', 'src/billing/public.ts', "export * from './ledger'\n"],
  ['TypeScript, loaded on demand', 'src/billing/Ledger.tsx', 'src/app.tsx', "const Ledger = lazy(() => import('./billing/Ledger'))\n"],
  ['JavaScript, require', 'lib/ledger.js', 'index.js', "const { total } = require('./lib/ledger')\n"],
  ['JavaScript, a short name with its extension', 'src/a.mjs', 'src/app.mjs', "import { total } from './a.mjs'\n"],
  ['Python, after an if on the same line', 'app/billing/ledger.py', 'app/screen.py', 'if TYPE_CHECKING: from app.billing import ledger\n'],
  ['Python, in a command', 'app/billing/ledger.py', 'tools/check.sh', 'python -c "from app.billing.ledger import total; total()"\n'],
  ['Python, a short name with its extension', 'app/db.py', 'Makefile', 'lint:\n\truff check app/db.py\n'],
  ['HTML, a short name beside', 'web/a.js', 'web/page.html', '<script src="a.js"></script>\n'],
  ['Python, the module named in a text', 'app/billing/ledger.py', 'tests/test_log.py', 'LOGGER = "app.billing.ledger"\n'],
  ['Java', 'src/main/java/shop/billing/Ledger.java', 'src/main/java/shop/Screen.java', 'package shop;\n\nimport shop.billing.Ledger;\n'],
  ['Kotlin', 'src/main/kotlin/shop/billing/Ledger.kt', 'src/main/kotlin/shop/Screen.kt', 'import shop.billing.Ledger\n'],
  ['Scala', 'src/main/scala/shop/billing/Ledger.scala', 'src/main/scala/shop/Screen.scala', 'import shop.billing.{Invoice, Ledger}\n'],
  ['C#', 'src/Billing/Ledger.cs', 'src/Screen.cs', 'using Shop.Billing.Ledger;\n'],
  ['Ruby, relative', 'lib/ledger.rb', 'lib/screen.rb', "require_relative 'ledger'\n"],
  ['Ruby, from the load path', 'lib/shop/ledger.rb', 'bin/shop', "#!/usr/bin/env ruby\nrequire 'shop/ledger'\n"],
  ['Rust, the module', 'src/ledger.rs', 'src/main.rs', 'mod ledger;\n'],
  ['Rust, the file a crate opens with', 'crates/shop/src/lib.rs', 'crates/shop/tests/total.rs', 'use shop_core::total;\n', { 'crates/shop/Cargo.toml': '[package]\nname = "shop-core"\n' }],
  ['Rust, a module inside another', 'src/billing/ledger.rs', 'src/billing.rs', 'pub mod ledger;\n'],
  ['Rust, a group over several lines', 'src/billing/ledger.rs', 'src/app.rs', 'use crate::{\n    billing::{invoice, ledger},\n    screen,\n};\n'],
  ['Rust, what it holds', 'src/ledger.rs', 'src/screen.rs', 'use crate::ledger::{total, Entry};\n'],
  ['PHP, a class', 'src/Billing/Ledger.php', 'src/Screen.php', '<?php\n\nuse Shop\\Billing\\Ledger;\n'],
  ['Elixir', 'lib/shop/ledger.ex', 'lib/shop/screen.ex', 'defmodule Shop.Screen do\n  alias Shop.Ledger\nend\n', { 'lib/shop/ledger.ex': 'defmodule Shop.Ledger do\nend\n' }],
  ['Blade template', 'views/partials/ledger.blade.php', 'views/screen.blade.php', "@include('partials.ledger')\n"],
  ['Rails partial', 'app/views/shared/_ledger.html.erb', 'app/views/screen.html.erb', "<%= render 'shared/ledger' %>\n"],
  ['Haskell', 'src/Shop/Ledger.hs', 'app/Main.hs', 'import qualified Shop.Ledger as L\n'],
  ['Lua, beside', 'ledger.lua', 'main.lua', 'local ledger = require("ledger")\n'],
  ['Lua', 'shop/ledger.lua', 'main.lua', 'local ledger = require("shop.ledger")\n'],
  ['Sass, over several lines', 'styles/_ledger.scss', 'styles/app.scss', "@import\n  'colors',\n  'ledger';\n"],
  ['Sass, passed on', 'styles/_ledger.scss', 'styles/_index.scss', "@forward 'ledger';\n"],
  ['Serverless, a function of the file', 'src/functions/create.js', 'serverless.yml', 'functions:\n  create:\n    handler: src/functions/create.handler\n'],
  ['JavaScript, a short name from the root', 'public/sw.js', 'src/app.js', "navigator.serviceWorker.register('/sw.js')\n"],
  ['Shell, a short name after a command', 'scripts/lib.sh', 'scripts/run.sh', '#!/bin/sh\n. "$(dirname "$0")/lib.sh"\n'],
  ['Node, a short name run from its folder', 'scripts/run.sh', 'tools/release.js', "execSync('./run.sh', { cwd: 'scripts' })\n"],
  ['Python, a package run by its name', 'app/__main__.py', 'Dockerfile', 'CMD ["python", "-m", "app"]\n'],
  ['Docker, a file whose name starts with a dot', 'web/.npmrc', 'web/Dockerfile', 'COPY package.json .npmrc ./\n'],
  ['Docusaurus, a page by its path', 'docs/guides/ledger.md', 'sidebars.js', "module.exports = { docs: ['guides/ledger'] }\n"],
  ['Sass', 'styles/ledger.scss', 'styles/app.scss', "@use './ledger';\n"],
];

for (const [name, target, user, text, extra = {}] of IMPORTS) {
  test(`who-reads finds the import that leaves the extension out: ${name}`, () => {
    const found = ask({ [target]: 'x\n', [user]: text, ...extra }, target);
    if (name === 'Elixir') {
      assert.deepEqual([...found.reads, ...found.maybe], [user], found.out);
    } else {
      assert.deepEqual(found.reads, [user], found.out);
      assert.deepEqual(found.maybe, [], found.out);
    }
    assert.equal(found.status, 1, found.out);
  });
}

// ------------------------------------------------------- a file that speaks for its folder

const FOLDER_FILES = [
  ['TypeScript, index', 'src/billing/index.ts', 'src/app.ts', "import { total } from './billing'\n"],
  ['TypeScript, index named', 'src/billing/index.ts', 'src/app.ts', "import { total } from './billing/index'\n"],
  ['TypeScript, index from inside', 'src/billing/index.ts', 'src/billing/report.ts', "import { total } from '.'\n"],
  ['Python, package', 'app/billing/__init__.py', 'app/screen.py', 'from app.billing import total\n'],
  ['Rust, mod', 'src/billing/mod.rs', 'src/main.rs', 'mod billing;\n'],
  ['GitHub Actions, the folder of an action', '.github/actions/setup/action.yml', '.github/workflows/ci.yml', 'steps:\n  - uses: ./.github/actions/setup\n'],
  ['Compose, the folder of a Dockerfile', 'api/Dockerfile', 'compose.yml', 'services:\n  api:\n    build: ./api\n'],
  ['Go, the folder of a command', 'cmd/api/main.go', 'Makefile', 'build:\n\tgo build ./cmd/api\n'],
];

for (const [name, target, user, text] of FOLDER_FILES) {
  test(`who-reads finds the import that names the folder of the file: ${name}`, () => {
    const found = ask({ [target]: 'x\n', [user]: text }, target);
    assert.deepEqual(found.reads, [user], found.out);
    assert.equal(found.status, 1, found.out);
  });
}

// ------------------------------------------------- a file used without being named

// In these languages code uses what the file declares and may never write the file's name.
const DECLARED = [
  ['Go, the same package', 'billing/ledger.go', 'package billing\n\nfunc TotalWithTax(v int) int { return v }\n', 'billing/report.go', 'package billing\n\nfunc Report() int { return TotalWithTax(1) }\n'],
  ['Go, another package', 'billing/ledger.go', 'package billing\n\nfunc TotalWithTax(v int) int { return v }\n', 'cmd/main.go', 'package main\n\nimport "example.com/shop/billing"\n\nfunc main() { billing.TotalWithTax(1) }\n'],
  ['Go, the package with the name of the file', 'ledger/ledger.go', 'package ledger\n\nfunc Total(v int) int { return v }\n', 'cmd/main.go', 'package main\n\nimport (\n\t"fmt"\n\n\t"example.com/shop/ledger"\n)\n\nfunc main() { fmt.Println(ledger.Total(1)) }\n'],
  ['C#, a method that extends another type', 'src/LedgerExtensions.cs', 'namespace Shop;\n\npublic static class LedgerExtensions\n{\n    public static decimal WithTax(this decimal value) => value;\n}\n', 'src/Screen.cs', 'namespace Shop;\n\nclass Screen { decimal total = 10m.WithTax(); }\n'],
  ['Kotlin, an enum class', 'src/shop/Kinds.kt', 'package shop\n\nenum class LedgerKind { IN, OUT }\n', 'src/shop/Screen.kt', 'package shop\n\nval kind = LedgerKind.IN\n'],
  ['Scala, a case class', 'src/shop/Model.scala', 'package shop\n\ncase class LedgerEntry(value: Int)\n', 'src/shop/Screen.scala', 'package shop\n\nval entry = LedgerEntry(1)\n'],
  ['Ruby, a class inside a module', 'lib/shop/entry.rb', 'class Shop::LedgerEntry\nend\n', 'app/jobs/close.rb', 'Shop::LedgerEntry.close\n'],
  ['C, the header in another folder', 'src/ledger.c', '#include <shop/ledger.h>\n\nint total(int v) { return v; }\n', 'src/main.c', '#include <shop/ledger.h>\n', { 'include/shop/ledger.h': 'int total(int v);\n' }],
  ['Erlang', 'src/ledger.erl', '-module(ledger).\n-export([total/1]).\n', 'src/screen.erl', 'show() -> ledger:total(1).\n'],
  ['Terraform', 'infra/network.tf', 'resource "aws_vpc" "main_network" {\n}\n', 'infra/app.tf', 'vpc_id = aws_vpc.main_network.id\n'],
  ['Go, a group of declarations', 'billing/errors.go', 'package billing\n\nvar (\n\tErrNotFound = errors.New("not found")\n)\n', 'cmd/main.go', 'package main\n\nfunc main() { _ = billing.ErrNotFound }\n'],
  ['Go, a name both packages declare', 'internal/db/config.go', 'package db\n\ntype Config struct {\n\tDSN string\n}\n', 'internal/server/config.go', 'package server\n\ntype Config struct {\n\tDB db.Config\n}\n'],
  ['Swift, a name that another file of the folder has inside a type', 'App/Models/Types.swift', 'enum Status { case open, closed }\n', 'App/Screens/Home.swift', 'struct Home {\n    let status: Status = .open\n}\n', { 'App/Screens/Upload.swift': 'struct Upload {\n    enum Status { case idle, busy }\n}\n' }],
  ['Swift, a property of an extension', 'App/String+Validation.swift', 'extension String {\n    var isValidEmail: Bool { contains("@") }\n}\n', 'App/Screen.swift', 'let ok = email.isValidEmail\n'],
  ['Kotlin, a suspend function', 'src/shop/Api.kt', 'package shop\n\nsuspend fun fetchLedger(id: Int) = id\n', 'src/shop/Screen.kt', 'package shop\n\nval ledger = fetchLedger(1)\n'],
  ['Kotlin, a constant', 'src/shop/Urls.kt', 'package shop\n\nconst val API_URL = "x"\n', 'src/shop/Client.kt', 'package shop\n\nval client = open(API_URL)\n'],
  ['C, a function with its prototype elsewhere', 'src/report.c', 'int cmd_report(int argc) {\n  return argc;\n}\n', 'src/main.c', '#include "commands.h"\n\nint main(void) { return cmd_report(1); }\n'],
  ['C#, a record struct', 'src/Money.cs', 'namespace Shop;\n\npublic readonly record struct Money(decimal Amount);\n', 'src/Order.cs', 'namespace Shop;\n\nclass Order { Money total; }\n'],
  ['C#, the other half of a partial class', 'src/Ledger.Validation.cs', 'namespace Shop;\n\npublic partial class Ledger\n{\n    private bool IsValid() => true;\n}\n', 'src/Ledger.cs', 'namespace Shop;\n\npublic partial class Ledger\n{\n    public bool Ok => IsValid();\n}\n'],
  ['Ruby, a constant', 'lib/money.rb', 'Money = Struct.new(:amount)\n', 'app/order.rb', 'total = Money.new(1)\n'],
  ['R, a function', 'R/tax.R', 'total_with_tax <- function(v) v * 1.2\n', 'R/report.R', 'print(total_with_tax(1))\n'],
  ['Prisma, a model', 'prisma/schema.prisma', 'model LedgerEntry {\n  id Int @id\n}\n', 'src/app.ts', "import type { LedgerEntry } from '@prisma/client'\n"],
  ['Protocol buffers, a message', 'proto/ledger.proto', 'message LedgerEntry {\n}\n', 'server/main.go', 'package main\n\nfunc show(e *pb.LedgerEntry) {}\n'],
  ['Terraform, a local', 'infra/tags.tf', 'locals {\n  common_tags = {}\n}\n', 'infra/app.tf', 'tags = local.common_tags\n'],
  ['Swift, a name with an accent', 'App/Date+Mes.swift', 'extension Date {\n    func iníciodoMês() -> Int { 1 }\n}\n', 'App/Screen.swift', 'let day = Date().iníciodoMês()\n'],
  ['Swift, the type of the file', 'App/Ledger.swift', 'struct Ledger {}\n', 'App/Screen.swift', 'let ledger = Ledger()\n'],
  ['Swift, an extension', 'App/Date+Billing.swift', 'extension Date {\n    func billingMonth() -> Int { 1 }\n}\n', 'App/Screen.swift', 'let month = Date().billingMonth()\n'],
  ['Kotlin, a function of the package', 'src/shop/Money.kt', 'package shop\n\nfun formatPrice(v: Int) = "$v"\n', 'src/shop/Screen.kt', 'package shop\n\nval label = formatPrice(10)\n'],
  ['Java, the same package', 'src/shop/Ledger.java', 'package shop;\n\npublic class Ledger {}\n', 'src/shop/Screen.java', 'package shop;\n\nclass Screen { Ledger ledger; }\n'],
  ['C#, the same namespace', 'src/Ledger.cs', 'namespace Shop;\n\npublic sealed class Ledger {}\n', 'src/Screen.cs', 'namespace Shop;\n\nclass Screen { Ledger ledger; }\n'],
  ['Ruby, loaded by the framework', 'app/models/ledger_entry.rb', 'class LedgerEntry\nend\n', 'app/controllers/screen_controller.rb', 'class ScreenController\n  def show = LedgerEntry.all\nend\n'],
];

for (const [name, target, source, user, text, extra = {}] of DECLARED) {
  test(`who-reads says maybe for code that uses what the file declares: ${name}`, () => {
    const found = ask({ [target]: source, [user]: text, ...extra }, target);
    assert.deepEqual([...found.reads, ...found.maybe], [user], found.out);
    assert.equal(found.status, 1, found.out);
  });
}

// A name of two words or more is seldom something else: in a text, in a tag or in a file of another
// kind it is a "maybe".
const NAMED_IN_TEXT = [
  ['dbt, a model', 'models/staging/stg_orders.sql', 'models/orders.sql', "select * from {{ ref('stg_orders') }}\n"],
  ['Django, a tag library', 'billing/templatetags/ledger_tags.py', 'billing/templates/page.html', '{% load ledger_tags %}\n'],
  ['Django, a command', 'billing/management/commands/close_ledger.py', 'app/jobs.py', 'call_command("close_ledger")\n'],
  ['ASP.NET, a partial', 'Views/Shared/_LoginPartial.cshtml', 'Views/Shared/_Layout.cshtml', '<partial name="_LoginPartial" />\n'],
  ['Nuxt, a component loaded by the framework', 'components/LedgerTable.vue', 'pages/index.vue', '<template><LedgerTable /></template>\n'],
  ['CMake, a module', 'cmake/CompilerWarnings.cmake', 'CMakeLists.txt', 'include(CompilerWarnings)\n'],
];

for (const [name, target, user, text] of NAMED_IN_TEXT) {
  test(`who-reads says maybe for the name of the file in a text or a tag: ${name}`, () => {
    const found = ask({ [target]: 'x\n', [user]: text }, target);
    assert.deepEqual([...found.reads, ...found.maybe], [user], found.out);
    assert.equal(found.status, 1, found.out);
  });
}

// ------------------------------------------------------ no use found, and the same word

// A name of one word is a common word too. The script does not take it for a use, and shows where
// it is, so whoever asks sees what a plain "nobody" would hide.
const SAME_WORD = [
  ['Express, a view', 'views/index.ejs', 'app.js', "res.render('index', { title: 'Express' })\n"],
  ['Rails, a partial', 'app/views/posts/_form.html.erb', 'app/views/posts/new.html.erb', '<%= render "form", post: @post %>\n'],
  ['Laravel, a view', 'resources/views/welcome.blade.php', 'routes/web.php', "<?php\nreturn view('welcome');\n"],
  ['i18next, a namespace', 'public/locales/en/billing.json', 'src/app.tsx', "const { t } = useTranslation('billing')\n"],
  ['uvicorn, an application', 'backend/main.py', 'Dockerfile', 'CMD ["uvicorn", "main:app"]\n'],
];

for (const [name, target, user, text] of SAME_WORD) {
  test(`who-reads shows the line that has the name of the file when it finds no use: ${name}`, () => {
    const found = ask({ [target]: 'x\n', [user]: text }, target);
    assert.deepEqual([...found.reads, ...found.maybe], [], found.out);
    assert.deepEqual(found.words, [user], found.out);
    assert.equal(found.status, 0, found.out);
    assert.match(found.out, /No use found/, found.out);
  });
}

test('who-reads puts the likely lines first among the ones that have the word, and counts the rest', () => {
  const files = { 'backend/report.py': 'x = 1\n', 'zz/job.py': 'run("report")\n' };
  for (let i = 10; i < 40; i += 1) files[`src/part${i}.py`] = `report = ${i}\n`;
  const found = ask(files, 'backend/report.py');
  assert.equal(found.words[0], 'zz/job.py', found.out);
  assert.equal(found.words.length, 5, found.out);
  assert.match(found.out, /^ {2}\.\.\. 26 more file\(s\) with the word "report"/m, found.out);
});

test('who-reads shows the use it leaves out because the file that has it declares the same name', () => {
  const found = ask({
    'internal/db/config.go': 'package db\n\ntype Config struct {\n\tDSN string\n}\n',
    'internal/web/config.go': 'package web\n\nimport dbcfg "example.com/shop/internal/db"\n\ntype Config struct {\n\tDB dbcfg.Config\n}\n',
  }, 'internal/db/config.go');
  assert.deepEqual([...found.maybe, ...found.words], ['internal/web/config.go'], found.out);
});

test('who-reads names what it looked for when nothing uses what the file declares', () => {
  const found = ask({ 'billing/ledger.go': 'package billing\n\nfunc TotalWithTax(v int) int { return v }\n' }, 'billing/ledger.go');
  assert.equal(found.status, 0, found.out);
  assert.match(found.out, /looked for what it declares: TotalWithTax$/m, found.out);
  const unknown = ask({ 'src/ledger.cob': 'IDENTIFICATION DIVISION.\n' }, 'src/ledger.cob');
  assert.match(unknown.out, /recognized nothing that it declares/, unknown.out);
});

test('who-reads tells the person to read the lines marked maybe, and never that a reader is proven', () => {
  const [, target, source, user, text] = DECLARED.find(([name]) => name === 'Swift, the type of the file');
  const { out } = ask({ [target]: source, [user]: text }, target);
  assert.match(out, /maybe/);
  assert.doesNotMatch(out, /generator reads what the change touches/);
});

// ------------------------------------------------------------------- what is not a reader

test('who-reads exits 0 when no code has the name of the file or a name it declares', () => {
  const found = ask({
    'app/billing/ledger.py': 'def total_with_tax():\n    return 1\n',
    'app/screen.py': 'from app.billing import invoices\n\ndef show():\n    return invoices\n',
    'docs/ledger.md': 'The ledger calls total_with_tax.\n',
  }, 'app/billing/ledger.py');
  assert.equal(found.status, 0, found.out);
  assert.deepEqual([...found.reads, ...found.maybe], [], found.out);
});

test('who-reads leaves out the import of another file with the same name', () => {
  const files = {
    'app/billing/store.py': 'class BillingStore: ...\n',
    'app/inbox/store.py': 'class InboxStore: ...\n',
    'app/billing/report.py': 'from .store import BillingStore\n',
    'app/inbox/reader.py': 'from .store import InboxStore\n',
    'app/screen.py': 'from app.inbox.store import InboxStore\n',
    'app/panel.py': 'from app.inbox import store\n',
    'web/billing/view.ts': "import { x } from './store'\n",
    'web/billing/store.ts': 'export const x = 1\n',
  };
  const found = ask(files, 'app/billing/store.py');
  assert.deepEqual(found.reads, ['app/billing/report.py'], found.out);
  assert.deepEqual(found.maybe, [], found.out);
});

test('who-reads leaves out a package from outside with the name of the file', () => {
  const python = ask({
    'app/__init__.py': '',
    'app/jobs/__init__.py': '',
    'app/jobs/queue.py': 'x = 1\n',
    'app/web/server.py': 'import queue\nfrom queue import Queue\nfrom http import queue\n',
    'app/email.py': 'x = 1\n',
    'app/web/mail.py': 'from email.mime.text import MIMEText\n',
  }, 'app/jobs/queue.py');
  assert.equal(python.status, 0, python.out);
  const script = ask({
    'package.json': '{ "dependencies": { "axios": "1.0.0", "next": "16.0.0" } }\n',
    'src/lib/axios.ts': 'export {}\n',
    'src/lib/http.ts': "import axios from 'axios'\nimport { axios as client } from 'next/axios'\n",
    'src/lib/old.js': "const axios = require('axios')\n",
  }, 'src/lib/axios.ts');
  assert.equal(script.status, 0, script.out);
});

test('who-reads does not cry wolf over the names that every project shares', () => {
  const django = { 'billing/models.py': 'class Ledger: ...\n', 'billing/views.py': 'from .models import Ledger\n' };
  for (let i = 0; i < 15; i += 1) django[`shop${i}/migrations/0001.py`] = 'from django.db import migrations, models\n';
  assert.deepEqual(ask(django, 'billing/models.py').maybe, []);
  const nest = { 'package.json': '{ "dependencies": { "@nestjs/common": "11" } }\n', 'src/common/index.ts': 'export {}\n', 'src/main.ts': "import { x } from './common'\n" };
  for (let i = 0; i < 15; i += 1) nest[`src/s${i}.service.ts`] = "import { Injectable } from '@nestjs/common'\n";
  const found = ask(nest, 'src/common/index.ts');
  assert.deepEqual([found.reads, found.maybe], [['src/main.ts'], []], found.out);
  const go = {};
  for (let i = 10; i < 25; i += 1) {
    go[`internal/m${i}/service.go`] = `package m${i}\n\ntype Service struct{}\n\nfunc New() *Service { return nil }\n`;
    go[`internal/m${i}/handler.go`] = `package m${i}\n\ntype Handler struct{ s *Service }\n`;
  }
  assert.deepEqual(ask(go, 'internal/m17/service.go').maybe, ['internal/m17/handler.go']);
});

// [case, target, the other files, what is marked]
const NOT_THIS_FILE = [
  ['a document about the requirements is prose', 'src/ledger.ts', { 'docs/requirements.md': 'The totals live in src/ledger.ts.\n' }],
  ['a file with a longer name', 'src/app/hero.ts', { 'src/app/hero.service.ts': 'export {}\n', 'src/app/app.component.ts': "import { HeroService } from './hero.service'\n" }],
  ['a package of the project with the name of a common word', 'apps/web/src/index.tsx', { 'apps/web/package.json': '{ "name": "web" }\n', 'apps/mobile/src/platform.ts': "export const isWeb = Platform.OS === 'web'\n" }],
  ['a module of another crate with the name of this one', 'crates/config/src/lib.rs', { 'crates/config/Cargo.toml': '[package]\nname = "config"\n', 'crates/api/src/main.rs': 'mod config;\n', 'web/settings.js': 'module.exports = config;\n' }],
  ['a table of a schema', 'src/auth/users.ts', { 'db/001.sql': 'select id from auth.users;\n' }],
  ['a message', 'cmd/api/config.go', { 'cmd/api/run.go': 'package main\n\nvar err = fmt.Errorf("load config: %w", cause)\n' }],
  ['a message in a script', 'src/lib/data.ts', { 'src/app/page.tsx': "toast.error('Failed to load data')\n" }],
  ['what comes with Python', 'app/core/logging.py', { 'app/core/security.py': 'import logging\n', 'app/jobs/run.py': 'from logging import getLogger\n' }],
  ['what comes with Node', 'src/lib/crypto.ts', { 'src/token.ts': "import { randomUUID } from 'node:crypto'\nimport { createHash } from 'crypto'\n" }],
  ['a package that ends in the name of the folder of a Dockerfile', 'server/Dockerfile', { 'src/page.ts': "import { NextResponse } from 'next/server'\n" }],
  ['a directive with the name of a block', 'prisma/schema.prisma', { 'src/page.tsx': "'use client'\n" }, 'generator client {\n}\n'],
  ['half of a name with a hyphen', 'Public/Get-Ledger.ps1', { 'build.ps1': 'Get-ChildItem .\n' }, 'function Get-Ledger {\n}\n'],
];

for (const [name, target, files, source = 'x\n'] of NOT_THIS_FILE) {
  test(`who-reads does not mark what is not the file: ${name}`, () => {
    const found = ask({ [target]: source, ...files }, target);
    assert.deepEqual([...found.reads, ...found.maybe], [], found.out);
    assert.equal(found.status, 0, found.out);
  });
}

test('who-reads does not prove a reader by a key that mirrors a folder', () => {
  const found = ask({ 'app/views/orders/index.html.erb': 'x\n', 'app/mailers/order_mailer.rb': "subject = t('orders.index.title')\n" }, 'app/views/orders/index.html.erb');
  assert.deepEqual(found.reads, [], found.out);
});

test('who-reads takes a name of two words that is all over the project for a common word', () => {
  const files = { 'backend/payment_method.py': 'x = 1\n' };
  for (let i = 10; i < 40; i += 1) files[`web/part${i}.ts`] = "const key = 'payment_method'\n";
  const found = ask(files, 'backend/payment_method.py');
  assert.deepEqual([...found.reads, ...found.maybe], [], found.out);
  assert.equal(found.words.length, 5, found.out);
});

test('who-reads reads a bundle of one line in the time of its length', () => {
  const started = Date.now();
  const found = ask({
    'internal/tree/node.go': 'package tree\n\ntype Node struct{ ID int }\n',
    'web/app.js': 'class Node {}\n',
    'web/vendor.min.js': `${'Node.create({ value: 1, next: null, prev: null }); '.repeat(60_000)}\n`,
  }, 'internal/tree/node.go');
  assert.equal(typeof found.status, 'number', found.out);
  assert.ok(Date.now() - started < 10_000, `${Date.now() - started} ms`);
});

test('who-reads finds a tracked file that .gitignore also names', () => {
  withSandbox((box) => {
    box.write('src/ledger.ts', 'export {}\n');
    box.write('.gitignore', 'dist/\n');
    box.write('dist/run.js', "require('../src/ledger.ts')\n");
    box.git('add', '-A');
    box.git('add', '-f', 'dist/run.js');
    const result = runScript('who-reads.mjs', [box.repo, 'src/ledger.ts'], box.env());
    assert.match(result.stdout, /^ {2}reads dist\/run\.js:1:/m, result.out);
  });
});

test('who-reads at the root of the project leaves out the import of the file beside', () => {
  const found = ask({ 'types.ts': 'export {}\n', 'src/cart/types.ts': 'export {}\n', 'src/cart/view.ts': "import type { T } from './types'\n" }, 'types.ts');
  assert.deepEqual([...found.reads, ...found.maybe], [], found.out);
});

test('who-reads leaves out the folder of the tests that mirrors the package', () => {
  const found = ask({
    'src/shop/billing/__init__.py': 'x = 1\n',
    'src/shop/screen.py': 'from shop.billing import x\n',
    'tests/billing/support.py': 'y = 1\n',
    'tests/billing/test_total.py': 'from tests.billing import support\n',
  }, 'src/shop/billing/__init__.py');
  assert.deepEqual(found.reads, ['src/shop/screen.py'], found.out);
  assert.deepEqual(found.maybe, [], found.out);
});

test('who-reads says maybe for a short path of the project whose folder it does not know', () => {
  const found = ask({ 'packages/kit/src/components/Button.tsx': 'x\n', 'apps/web/page.tsx': "import { Button } from '@acme/ui/Button'\n" }, 'packages/kit/src/components/Button.tsx');
  assert.deepEqual(found.maybe, ['apps/web/page.tsx'], found.out);
  assert.equal(found.status, 1, found.out);
});

test('who-reads shows the import of a file that also has the name in a comment', () => {
  const found = ask({ 'app/billing/ledger.py': 'x = 1\n', 'tests/test_ledger.py': '# Tests of ledger.py\nfrom app.billing import ledger\n' }, 'app/billing/ledger.py');
  assert.match(found.out, /^ {2}reads tests\/test_ledger\.py:2:from app\.billing import ledger$/m, found.out);
});

test('who-reads does not take a call, an address or an alias with the name of the file for a reader', () => {
  const found = ask({
    'src/lib/sort.ts': 'export {}\n',
    'src/lib/list.ts': 'export const list = [2, 1]\n  .filter(Boolean)\n  .sort((a, b) => a - b)\n',
    'src/app.ts': "import { by as sort } from './other'\nfetch('/lib/sort?page=1')\nfetch(`${API}/lib/sort`)\nt('lib.sort.title')\n",
  }, 'src/lib/sort.ts');
  assert.deepEqual([...found.reads, ...found.maybe], [], found.out);
});

test('who-reads does not take a longer name for the file', () => {
  const found = ask({
    'src/ledger.ts': 'export {}\n',
    'src/app.ts': "import { a } from './ledger-lock'\nimport { b } from './my_ledger'\nimport { c } from './ledgers'\nimport { d } from './ledger/total'\n",
    'src/data.mjs': 'export {}\n',
  }, 'src/ledger.ts');
  assert.deepEqual([...found.reads, ...found.maybe], [], found.out);
  assert.equal(found.status, 0, found.out);
});

// In these languages only an import uses a file: a variable, a key or a function with the same
// name says nothing, and a "maybe" on every common word would hide the ones that count.
for (const [name, target, files] of [
  ['Python', 'src/state/store.py', { 'src/state/store.py': 'def save_all(): ...\n', 'src/app.py': 'store = {}\nstore["store"] = save_all\nself.store.get(1)\n' }],
  ['TypeScript', 'src/state/store.ts', { 'src/state/store.ts': 'export function saveAll() {}\n', 'src/app.ts': 'const store = saveAll()\nstore.get("store")\n' }],
]) {
  test(`who-reads does not take a common word for a use where only an import uses a file: ${name}`, () => {
    const found = ask(files, target);
    assert.equal(found.status, 0, found.out);
    assert.deepEqual([...found.reads, ...found.maybe], [], found.out);
    assert.deepEqual(found.words, [Object.keys(files)[1]], found.out);
  });
}

test('who-reads shows a few maybe lines, the rarest name first, and counts the rest', () => {
  const files = { 'App/Ledger.swift': 'struct Ledger {}\nstruct RareEntry {}\n', 'App/Zed.swift': 'let zed = RareEntry()\n' };
  for (let i = 10; i < 40; i += 1) files[`App/Part${i}.swift`] = `let part${i} = Ledger()\n`;
  const found = ask(files, 'App/Ledger.swift');
  assert.equal(found.status, 1, found.out);
  assert.equal(found.maybe.length, 12, found.out);
  assert.equal(found.maybe[0], 'App/Zed.swift', found.out);
  assert.match(found.out, /^ {2}\.\.\. 19 more marked maybe/m, found.out);
});

test('who-reads shows a reader by path before the imports, and names every reader it does not show', () => {
  const files = { 'src/components/Button.tsx': 'x\n', 'tests/snapshot.test.ts': "expect(read('src/components/Button.tsx')).toMatchSnapshot()\n" };
  for (let i = 10; i < 60; i += 1) files[`src/pages/page${i}.tsx`] = "import { Button } from '@/components/Button'\n";
  const found = ask(files, 'src/components/Button.tsx');
  assert.equal(found.reads[0], 'tests/snapshot.test.ts', found.out);
  assert.match(found.out, /\.\.\. 11 more \(narrow with git grep\), in: src\/pages\/page49\.tsx, .*src\/pages\/page59\.tsx$/m, found.out);
});

test('who-reads takes a folder or an absolute path as the file asked about', () => {
  withSandbox((box) => {
    box.write('src/api/client.ts', 'export {}\n');
    box.write('src/app.ts', "import { a } from './api/client'\n");
    box.git('add', '-A');
    for (const target of ['src/api', 'src/api/', `${box.repo}/src/api/client.ts`]) {
      const result = runScript('who-reads.mjs', [box.repo, target], box.env());
      assert.equal(result.status, 1, `${target}\n${result.out}`);
      assert.match(result.stdout, /^ {2}reads src\/app\.ts:1:/m, `${target}\n${result.out}`);
    }
  });
});

test('who-reads shows, for an import over several lines, the line it opens with and the name', () => {
  const { out } = ask({ 'app/billing/ledger.py': 'x = 1\n', 'app/screen.py': 'from app.billing import (\n    invoices,\n    ledger,\n)\n' }, 'app/billing/ledger.py');
  assert.match(out, new RegExp(`^ {2}reads app/screen\\.py:3:${escape('from app.billing import (')}.*ledger`, 'm'), out);
});
