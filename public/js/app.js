import { CatalyticNetwork, LIMITS } from './model.js';
import { NetworkGraph } from './graph.js';

const $ = id => document.getElementById(id);
let model, active = {}, page = 0, busy = false;
const PAGE_SIZE = 50;
const graph = new NetworkGraph($('network'), { onSelect: value => {
  $('chemical-select').value = value; inspectChemical();
}, onLayout: ({ paused, settled }) => {
  $('layout-toggle').textContent = paused ? 'Resume layout' : 'Pause layout';
  $('layout-toggle').setAttribute('aria-pressed', String(paused));
  $('layout-status').textContent = paused ? 'Layout paused' : settled ? 'Layout settled' : 'Live layout';
} });

function message(text, error = false) { $('message').textContent = text; $('message').classList.toggle('error', error); }
function readParameters() {
  const seed = $('seed').value.trim(), probability = $('probability').value.trim();
  if (seed === '' || probability === '') throw new RangeError('Enter a reaction probability and a random seed.');
  return { length: Number($('food-length').value), probability: Number(probability), seed: Number(seed) };
}
function update() {
  const selected = $('chemical-select').value;
  $('generation').textContent = model.generation;
  $('species-count').textContent = model.ChemicalHistory.length;
  $('reaction-count').textContent = model.Reactions.length;
  $('autocatalytic').textContent = model.IsAutocatalytic ? 'Yes' : 'No';
  $('advance').disabled = busy || !model.canAdvance;
  $('graph-caption').textContent = `${active.length}-bit food set · p = ${active.probability} · seed ${active.seed}`;
  $('network-summary').textContent = `${model.Chemicals.length} chemical entries · ${model.ChemicalHistory.length} distinct species · ${model.Reactions.filter(r => !r.Realized).length} pending reactions`;
  const display = graph.setNetwork(model);
  $('graph-note').textContent = display.shown < display.total ? `Graph shows the first ${display.shown} of ${display.total} reactions. The table includes all reactions.` : 'Select a chemical to explore its connections.';
  const options = new Map(model.ChemicalHistory.map(chem => [chem.StringValue, chem.IsInInitialFoodSet ? 'food' : 'present']));
  for (const reaction of model.Reactions) for (const value of [...reaction.Cleavages, ...reaction.Catalysts, ...reaction.Condensates])
    if (!options.has(value)) options.set(value, 'potential');
  $('chemical-select').replaceChildren(...[...options].sort(([a], [b]) => a.length - b.length || a.localeCompare(b)).map(([value, role]) => new Option(`${value} · ${role}`, value)));
  if (options.has(selected)) $('chemical-select').value = selected;
  inspectChemical(); renderReactions();
}
function inspectChemical() {
  if (!model) return;
  const value = $('chemical-select').value;
  const count = model.Chemicals.filter(chem => chem.StringValue === value).length;
  const food = model.ChemicalHistory.some(chem => chem.StringValue === value && chem.IsInInitialFoodSet);
  const catalyzes = model.Reactions.filter(r => r.Catalysts.includes(value)).length;
  const participates = model.Reactions.filter(r => r.Cleavages.includes(value) || r.Condensates.includes(value)).length;
  $('chemical-info').textContent = `${value} is ${food ? 'part of the initial food set' : count ? 'present in the network' : 'a potential chemical, not yet present'}. ${count} chemical ${count === 1 ? 'entry' : 'entries'}. Participates on a reaction side in ${participates} ${participates === 1 ? 'reaction' : 'reactions'} and catalyzes ${catalyzes}.`;
  graph.select(value);
}
function renderReactions() {
  const query = $('reaction-filter').value.trim();
  const reactions = model.Reactions.filter(r => [...r.Cleavages, ...r.Catalysts, ...r.Condensates].some(value => value.includes(query)));
  page = Math.max(0, Math.min(page, Math.ceil(reactions.length / PAGE_SIZE) - 1));
  const rows = reactions.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(reaction => {
    const row = document.createElement('tr');
    for (const text of [reaction.Cleavages.join(' + '), reaction.Catalysts.join(', '), reaction.Condensates.join(' + '), reaction.Realized ? 'Realized' : 'Pending']) {
      const cell = document.createElement('td'); cell.textContent = text; row.append(cell);
    }
    row.lastElementChild.className = reaction.Realized ? 'realized' : 'pending'; return row;
  });
  if (!rows.length) {
    const row = document.createElement('tr'), cell = document.createElement('td'); cell.colSpan = 4;
    cell.textContent = model.Reactions.length ? 'No reactions match this chemical.' : 'No reactions were sampled. Try a new seed or a higher probability.';
    row.append(cell); rows.push(row);
  }
  $('reaction-rows').replaceChildren(...rows);
  $('reaction-results').textContent = reactions.length ? `${page * PAGE_SIZE + 1}–${Math.min((page + 1) * PAGE_SIZE, reactions.length)} of ${reactions.length} reactions` : '0 reactions';
  $('previous-page').disabled = page === 0; $('next-page').disabled = (page + 1) * PAGE_SIZE >= reactions.length;
}
async function act(operation) {
  if (busy) return;
  busy = true; $('advance').disabled = true;
  $('network-form').querySelector('button[type="submit"]').disabled = true;
  $('experiment').setAttribute('aria-busy', 'true');
  // Allow the pending state to paint before bounded model work.
  await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
  try { operation(); } catch (error) { message(error.message, true); }
  finally {
    busy = false; $('advance').disabled = !model?.canAdvance;
    $('network-form').querySelector('button[type="submit"]').disabled = false;
    $('experiment').removeAttribute('aria-busy');
  }
}
function newNetwork() {
  const parameters = readParameters();
  const next = new CatalyticNetwork(parameters);
  model = next; active = { ...parameters }; page = 0; $('reaction-filter').value = '';
  update();
  message(model.AnyUnrealized ? 'Your network is ready. Advance a generation to realize its pending reactions.' : 'No reactions were sampled. Try a new seed or a higher probability.');
}
$('network-form').addEventListener('submit', event => { event.preventDefault(); act(newNetwork); });
$('advance').addEventListener('click', () => act(() => {
  if (!model?.advance()) return;
  page = 0; update();
  if (model.Chemicals.length > LIMITS.advanceEntries) message(`Generation ${model.generation} complete. The original growth limit of 40 chemical entries has been reached.`);
  else if (!model.AnyUnrealized) message(`Generation ${model.generation} complete. No pending reactions remain; this network has stopped growing.`);
  else message(`Generation ${model.generation} complete. ${model.Reactions.filter(r => !r.Realized).length} reactions are ready for the next generation.`);
}));
$('random-seed').addEventListener('click', () => { $('seed').value = crypto.getRandomValues(new Uint32Array(1))[0] & 2147483647; });
$('chemical-select').addEventListener('change', inspectChemical);
$('reaction-filter').addEventListener('input', () => { page = 0; renderReactions(); });
$('previous-page').addEventListener('click', () => { page--; renderReactions(); });
$('next-page').addEventListener('click', () => { page++; renderReactions(); });
$('zoom-in').addEventListener('click', () => graph.zoomBy(1.2));
$('zoom-out').addEventListener('click', () => graph.zoomBy(1 / 1.2));
$('fit').addEventListener('click', () => graph.fit());
$('layout-toggle').addEventListener('click', () => graph.setPaused(!graph.paused));
document.querySelectorAll('a[href="#status-explanation"]').forEach(link => link.addEventListener('click', () => { $('status-explanation').open = true; }));
try { newNetwork(); } catch (error) { message(`The simulation could not start: ${error.message}`, true); }
