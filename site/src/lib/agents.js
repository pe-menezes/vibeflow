// The install box of the home page: one command to copy, for the agent that is picked.
export const agents = [
  { name: 'Claude Code', command: 'claude plugin install vibeflow --marketplace pe-menezes/vibeflow' },
  { name: 'Codex', command: 'codex plugin marketplace add pe-menezes/vibeflow && codex plugin add vibeflow@vibeflow-marketplace' },
  { name: 'Cursor', command: 'npx setup-vibeflow@latest --cursor' },
  { name: 'Copilot', command: 'npx setup-vibeflow@latest --copilot' },
  { name: 'OpenCode', command: 'npx setup-vibeflow@latest --opencode' },
  { name: 'Hermes', command: 'hermes plugins install pe-menezes/vibeflow/plugins/vibeflow && hermes plugins enable vibeflow' },
];

export function install(document, clipboard, copied = () => {}) {
  const commands = [...document.querySelectorAll('[data-command]')];
  const picks = [...document.querySelectorAll('[data-agent]')];
  const copy = document.querySelector('[data-copy]');
  const label = copy.textContent;
  picks.forEach((pick, i) => pick.addEventListener('click', () => {
    picks.forEach((other, j) => other.setAttribute('aria-pressed', String(i === j)));
    commands.forEach((command, j) => { command.hidden = i !== j; });
    copy.textContent = label;
  }));
  copy.addEventListener('click', async () => {
    try {
      await clipboard.writeText(commands.find((command) => !command.hidden).textContent.trim());
    } catch {
      return; // the browser refused: the command is there to select by hand
    }
    copy.textContent = copy.dataset.copied;
    copied();
    setTimeout(() => { copy.textContent = label; }, 1800);
  });
}
