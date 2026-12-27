// What the secret detector of the loop kit holds back, and what it lets through. It has to know a
// secret by its shape and not by a brand or a name of a list, and to leave ordinary code alone.
// Every value is made up and assembled at run time, so no secret scanner flags this file.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { SCRIPTS_DIR, runScript, withSandbox } from './loop-helpers.mjs';

const WORD = `${'giraffe'}${'Blue2026'}`;
const PUNCTUATED = `${'giraffe'}${'!Blue.20%26'}`;
const RANDOM = `${'q8f3kQ2mZr7Lw0pX'}${'vN5tYcB1dHjGsUeAo9iRq4TnKbE'}=`;
const SLASHED = `/${RANDOM.slice(1)}`;
const HEX = `${'9f86d081884c7d65'}${'9a2feaa0c55ad015a3bf4f1b2b0b822c'}`;
const JWT = `${'ey'}${'JhbGciOiJIUzI1NiJ9'}.${'ey'}${'Jyb2xlIjoic2VydmljZSJ9'}.${'c2lnbmVkLWJ5LW5vYm9keS0x'}`;
const url = (scheme, user, rest = 'db:5432/shop') => `${scheme}${'://'}${user}:${WORD}@${rest}`;

// [what, line]
const HOLDS = [
  ['a Redis address with a password and no user', `REDIS_URL=${url('redis', '', 'cache:6379')}`],
  ['Redis over TLS', `REDIS_URL=${url('rediss', 'default', 'cache:6379')}`],
  ['a queue over TLS', `QUEUE_URL=${url('amqps', 'shop', 'queue:5671')}`],
  ['SQL Server', `DB_URL=${url('mssql', 'sa', 'db:1433')}`],
  ['MariaDB', `DB_URL=${url('mariadb', 'shop')}`],
  ['a database address that names its driver', `DB_URL = "${url('postgresql+asyncpg', 'shop')}"`],
  ['a proxy', `https_proxy=${url('http', 'shop', 'proxy.local:8080')}`],
  ['a mail server', `url: ${url('smtps', 'apikey', 'smtp.example.com')}`],
  ['a git address with a token', `git clone ${url('https', 'x-access-token', 'github.com/shop/api.git')}`],
  ['a database password with a slash', `DATABASE_URL=${'postgres'}${'://'}shop:gira/ffe2026@db:5432/shop`],

  ['a short name in capitals', `DB_PASS=${WORD}`],
  ['a short name, quoted', `SMTP_PASS="${WORD}"`],
  ['a short name in camel case', `  dbPass: '${WORD}',`],
  ['a short name on its own', `{ "user": "shop", "pass": "${WORD}" }`],
  ['a short name in YAML', `  smtp_pass: ${WORD}`],
  ['another short name', `MYSQL_PWD=${WORD}`],
  ['a passphrase', `passphrase: '${WORD}'`],
  ['Portuguese', `senha = "${WORD}"`],
  ['Portuguese, in the middle of a name', `const senhaDoBanco = '${WORD}';`],
  ['Portuguese, in capitals', `SENHA_DO_BANCO=${WORD}`],
  ['Spanish', `contraseña: '${WORD}'`],
  ['Spanish, in capitals', `CONTRASENA=${WORD}`],
  ['French', `MOT_DE_PASSE=${WORD}`],
  ['German', `passwort: "${WORD}"`],

  ['punctuation in a .env file', `DB_PASSWORD=${PUNCTUATED}`],
  ['punctuation after export', `export API_TOKEN=${PUNCTUATED}`],
  ['punctuation in a Dockerfile', `ENV DB_PASSWORD=${PUNCTUATED}`],
  ['punctuation in a Compose list', `      - DB_PASSWORD=${PUNCTUATED}`],
  ['punctuation in YAML', `  password: ${PUNCTUATED}`],
  ['base64 that starts with a slash', `SESSION_SECRET=${SLASHED}`],
  ['a dollar sign that starts no variable', `DB_PASSWORD="${WORD}$1"`],
  ['a value cut by a carriage return', `API_TOKEN=${WORD}\rrest of the line`],
  ['a value cut by a Unicode line separator', `API_TOKEN=${WORD}\u2028rest of the line`],

  ['a variable before a command', `API_TOKEN=${WORD} npm start`],
  ['an option of a command', `mysql --password=${WORD} shop`],
  ['a variable given to a container', `docker run -e DB_PASSWORD=${WORD} shop/api`],
  ['a list of variables', `environment: ["DB_PASSWORD=${WORD}"]`],
  ['a connection string', `"Server=db;User Id=sa;Password=${WORD};Encrypt=True"`],
  ['a connection address', `url = "jdbc:sqlserver://db:1433;user=sa;password=${WORD}"`],
  ['a constant given to a function', `define( 'DB_PASSWORD', '${WORD}' );`],
  ['a property given to a function', `props.setProperty("db.password", "${WORD}");`],
  ['a tag', `    <password>${WORD}</password>`],
  ['a tag with a name', `    <string name="api_key">${WORD}</string>`],
  ['a setting in XML', `    <add key="DbPassword" value="${WORD}" />`],

  ['a generated key under a name in another language', `CHAVE_DO_SITE=${RANDOM}`],
  ['a generated key in code', `const chave = '${RANDOM}';`],
  ['a generated key in YAML', `  signing: ${RANDOM}`],
  ['a generated key alone on its line', `  '${RANDOM}',`],
  ['a generated key given to a function', `connect(address, "${RANDOM}")`],
  ['a generated key with the prefix of its service', `MAIL=${'re'}${'_'}${RANDOM.slice(0, 32)}`],
  ['a key in hexadecimal', `ENCRYPTION_KEY=${HEX}`],
  ['a key in small letters', `MAIL_KEY=key-${'3ax6xnjp29jd6fds'}${'4gc373sgvjxteol0'}`],
  ['a key in hexadecimal, in Portuguese', `chaveDeCifra: "${HEX}"`],
  ['a key in the query of an address', `curl "https://api.example.com/v1/orders?key=${RANDOM}"`],
  ['the signature of an address', `https://files.example.com/a.pdf?sig=${RANDOM}`],
  ['the address of a webhook', `${'https://hooks.slack'}${'.com/services/T'}00000000/B00000000/${RANDOM.slice(0, 24)}`],
  ['the address of another webhook', `url = "${'https://discord'}${'.com/api/webhooks/1'}23456789/${RANDOM}"`],
  ['a password in a document', `Password: \`${WORD}\``],
  ['a signed token', `SUPABASE_SERVICE_ROLE_KEY=${JWT}`],
  ['a signed token in code', `const service = '${JWT}'`],
  ['a bearer token', `Authorization: Bearer ${WORD}${WORD}`],
  ['a bearer token in a command', `curl -H "Authorization: Bearer ${WORD}${WORD}" https://api.example.com`],
];

const LETS_THROUGH = [
  ['an address whose password is a variable', `DATABASE_URL=${'postgres'}${'://'}shop:\${DB_PASSWORD}@db:5432/shop`],
  ['an address whose password is a shell variable', `REDIS_URL=${'redis'}${'://'}:$REDIS_PASSWORD@cache:6379`],
  ['an address made in Python', `url = f"${'mysql'}${'://'}{user}:{password}@{host}/shop"`],
  ['an address with its password masked', `connected to ${'postgres'}${'://'}shop:***@db:5432/shop`],
  ['an address in a document', `${'https'}${'://'}<user>:<password>@proxy.local`],
  ['an address with a port and an @ in its path', 'import "http://localhost:3000/@vite/client"'],
  ['a package address', 'src="https://cdn.example.com:443/npm/@shop/ui@1.2.3/index.js"'],

  ['a word that has "pass" in it', "bypass: 'cache-first-2026',"],
  ['a direction', 'compass = "north-east-2026"'],
  ['a count of tests', 'passed: "2026-12-26T10:00:00"'],
  ['the result of a test', 'PASS: orders-8b (Ran 25 tests)'],
  ['a round of a review', 'Case 1, third pass: `test_orders_12`, `test_orders_13`'],
  ['a list of what passed', 'ordersPass: MANUAL.md:287, 323'],
  ['a rule of a grammar', 'date-token = 1*non-delimiter'],
  ['the working folder', 'PWD=/home/shop/2026'],
  ['the option of a request', "credentials: 'same-origin',"],
  ['a message in Portuguese', "senha: 'Digite a sua senha',"],
  ['a rule of a form in Portuguese', "senha: 'obrigatória',"],
  ['the name of a field in Portuguese', 'name="senhaAtual"'],

  ['a setting read from another one', 'SECRET_KEY=settings.SECRET_KEY'],
  ['an argument read from another name', '    API_TOKEN=config.apiToken,'],
  ['a property of an object', '  password: request.body.password,'],
  ['a property that cannot be empty', '  token: session.current.token!,'],
  ['the fields of a form', "fields = ('username', 'password1', 'password2')"],
  ['a list of names', "keep('token', 'refreshToken2')"],
  ['a file and what is in it', "write('design-tokens.css', ':root{--space-1:4px}')"],
  ['a file and a key of it', "edit(root, 'core.tokens.json', 'space.10', { value: 4 })"],
  ['the file of the users of a machine', 'write("/etc/passwd", "root:x:0:0:root:/root:/bin/bash")'],
  ['an argument with the name of another', 'login(user=user1, password=new_password2)'],
  ['a tag with a sentence', '<password>Between 8 and 20 characters</password>'],
  ['what comes after a tag', '<b>token</b>2026-12-26T10:00'],
  ['a field of a pointer', '  token->start2end = 1;'],
  ['a file that a command writes', 'echo "$TOKEN">token2.txt'],
  ['an arrow', 'const token = (user) => user.accessToken2'],
  ['a comparison', 'if (tokens.length>maximum_tokens_2) return'],
  ['a command', 'TOKEN=$(cat token.txt)'],
  ['an argument of a script', 'PASSWORD=$1'],
  ['a variable with a default', 'API_KEY=${API_KEY:-}'],
  ['the address where a token is asked for', 'TOKEN_URL=https://auth.example.com/oauth/token'],

  ['the checksum of a package', `"integrity": "sha512-${RANDOM.slice(0, -1)}${RANDOM}=",`],
  ['the checksum of a Go module', `example.com/shop v1.2.3 h1:${RANDOM}`],
  ['the checksum of a script', `<script integrity="sha384-${RANDOM}">`],
  ['a commit', `revision: ${HEX.slice(0, 40)}`],
  ['a checksum', `checksum = "${HEX}"`],
  ['an identifier', 'id: 3f2504e0-4f89-41d3-9a0c-0305e82c3301'],
  ['a key of a cache', "key: 'orders-list-page-1-size-20-sort-asc-2024',"],
  ['the column of a table', 'primary_key: customer_identifier_2'],
  ['a long name', "handler: 'handleOAuth2CallbackRedirectResponseV2',"],
  ['a long path', "from: '/Users/shop/Projects/Api2/Sources/Http2/ClientV3'"],
  ['the name of a model', '"model": "Orca3-VL-235B-A22B-Thinking-2507-FP8",'],
  ['the address of a document', `[plan](https://docs.example.com/document/d/${RANDOM.slice(0, -1)}/edit)`],
  ['a list of videos', `"url": "https://video.example.com/watch?list=${RANDOM.slice(0, 34)}"`],
  ['the image of a page', `src="https://files.example.com/${HEX.slice(0, 32)}-Screen_Shot_2022-02-24_at_12.48.42.png"`],
  ['an identifier in a document', `the project is \`prj_${RANDOM.slice(0, 28)}\``],
  ['the identifier of a client', `clientId: '${RANDOM}',`],
  ['a public key', `PUBLIC_KEY=${RANDOM}`],
  ['where a token is read', '- `API_TOKEN`: `jobs/cron_2.py:266`'],
  ['another address with the word password', `# ${'ftp'}${'://'}username:password@example.com/file.zip`],
  ['an address with the word password', `see ${'https'}${'://'}user:password@example.com`],
  ['a bearer token that is a variable', 'Authorization: Bearer ${token}'],
  ['a bearer token in a document', 'Authorization: Bearer <token>'],
  ['the place of a bearer token', 'Authorization: Bearer YOUR_API_KEY_GOES_HERE'],
];

const cases = [...HOLDS.map(([what, line]) => ({ what, line, holds: true })), ...LETS_THROUGH.map(([what, line]) => ({ what, line }))]
  .map((each, index) => ({ ...each, path: `cases/${index}.txt` }));

let shared;
function packaged() {
  if (shared) return shared;
  withSandbox((box) => {
    for (const { path, line } of cases) box.write(path, `first\n${line}\nlast\n`);
    const out = join(box.root, 'package.md');
    const result = runScript('review-package.mjs', [box.repo, box.base, out], box.env());
    assert.equal(result.status, 0, result.out);
    shared = readFileSync(out, 'utf8');
  });
  return shared;
}

for (const { what, line, holds, path } of cases) {
  test(`the review package ${holds ? 'holds back' : 'keeps'} ${what}`, () => {
    const text = packaged();
    const entry = new RegExp(`^- ${path.replace('.', '\\.')} \\(\\d+ bytes, line 2\\)$`, 'm');
    if (holds) {
      assert.match(text, entry, line);
      assert.ok(!text.includes(line), line);
    } else {
      assert.doesNotMatch(text, entry, line);
      assert.ok(text.includes(`+${line}\n`), line);
    }
  });
}

test('check-briefing stops on each kind the detector knows, and on no ordinary line', () => {
  withSandbox((box) => {
    const file = join(box.root, 'feature-rules-executor.md');
    const checked = (lines) => {
      writeFileSync(file, `# Executor\n\n${lines.join('\n')}\n`);
      return runScript('check-briefing.mjs', [file], box.env());
    };
    const ordinary = checked(LETS_THROUGH.map(([, line]) => line));
    assert.doesNotMatch(ordinary.stdout, /secret or credential/, ordinary.out);
    for (const kind of ['Redis over TLS', 'a short name in capitals', 'Portuguese', 'punctuation in a .env file', 'a generated key in code', 'a key in hexadecimal', 'a signed token', 'a bearer token']) {
      const [, line] = HOLDS.find(([what]) => what === kind);
      const result = checked([line]);
      assert.equal(result.status, 2, `${kind}: ${result.out}`);
      assert.match(result.stdout, /^\[stop\] a secret or credential/m, kind);
    }
  });
});

test('the detector reads a long line in the time of its length', () => {
  const runs = ['a://:', 'http://a:', 'x="', ':', 'a1:', 'a1=b2,', "'a1b2c3d4", 'Bearer a1', 'eyJ', 'pass=a1', 'senha="a1b2c3d4"', 'x=a(1),'];
  withSandbox((box) => {
    runs.forEach((run, index) => box.write(`build/${index}.txt`, `${run.repeat(Math.ceil(100_000 / run.length))}\n`));
    const out = join(box.root, 'package.md');
    const result = spawnSync(process.execPath, [join(SCRIPTS_DIR, 'review-package.mjs'), box.repo, box.base, out, '--max-bytes', '9000000'], {
      env: box.env(), encoding: 'utf8', timeout: 10_000, killSignal: 'SIGKILL',
    });
    assert.equal(result.signal, null, 'review-package ends within the limit');
    assert.equal(result.status, 0, result.stderr);
  });
});
