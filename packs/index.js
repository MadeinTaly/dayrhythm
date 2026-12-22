import lightScenes from './light-scenes.js';
import aquariumReef from './aquarium-reef.js';
import screenFilter from './screen-filter.js';
import thermostat from './thermostat.js';
import irrigation from './irrigation.js';
import blinds from './blinds.js';
import poolPump from './pool-pump.js';
import evCharging from './ev-charging.js';
import growLight from './grow-light.js';
import officeHours from './office-hours.js';
import waterHeater from './water-heater.js';
import ventilation from './ventilation.js';
import petFeeder from './pet-feeder.js';
import presenceSimulation from './presence-simulation.js';
import gardenLighting from './garden-lighting.js';
import sleepWake from './sleep-wake.js';
import { BY_MODEL, BY_PACK } from './_line-names.js';
import { icons } from './_line-icons.js';

const list = [lightScenes, aquariumReef, screenFilter, thermostat, irrigation, blinds, poolPump, evCharging, growLight, officeHours, waterHeater, ventilation, petFeeder, presenceSimulation, gardenLighting, sleepWake];

/** id -> pack (plain config objects). */
export const packs = Object.fromEntries(list.map((p) => [p.id, p]));
export default packs;

/** JSON copy of a pack whose model icons are inline SVG line icons (see `dayrhythm/icons`) instead of emoji. */
export function withLineIcons(pack, opts) {
  const copy = JSON.parse(JSON.stringify(pack));
  for (const m of copy.models || []) {
    const name = (BY_PACK[copy.id] && BY_PACK[copy.id][m.id]) || BY_MODEL[m.id];
    // { names: true }: the icon name, for pages that registered the icon set (keeps the JSON short)
    if (name && icons[name]) m.icon = opts && opts.names ? name : icons[name];
  }
  return copy;
}
