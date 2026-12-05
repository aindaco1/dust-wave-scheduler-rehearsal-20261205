import { describe, it, expect } from 'vitest';
import { defaultSettings, settingsSchema } from '../src/model';
import { readProject } from '../../scripts/project-config.mjs';

describe('first installation', () => {
  it('uses the selected owner identity and starts paused', async () => {
    const { site } = await readProject();
    const defaults = settingsSchema.parse(defaultSettings(site.name, site.timezone, site.brand));
    expect(defaults.name).toBe(site.name);
    expect(defaults.enabled).toBe(false);
    expect(defaults.timezone).toBe(site.timezone);
    expect(defaults.types).toHaveLength(1);
    expect(defaults.types[0].duration).toBe(20);
    expect(defaults.types[0].name.en).toMatch(/Sample/);
    expect(defaults.requireIcloud).toBe(false);
  });
});
