/**
 * 3D 空间模板单测（Issue #12）
 *
 * 模板是产品内容：必须能被 schema 校验、id 唯一、尺寸为正、积木全部落在登记的 footprint 内，
 * 并且面积与长宽一致（选择器上展示的数字不能和几何对不上）。
 */
import { describe, expect, it } from 'vitest';
import {
  SITE_MATERIAL_IDS,
  SITE_OBSTACLE_KIND_LABEL,
  validateScenario,
} from '@toposmith/schema';
import { buildEmptyScenario } from '../../../scenarios';
import {
  DEFAULT_SITE_TEMPLATE_KEY,
  SITE_TEMPLATES,
  buildSiteTemplate,
  siteTemplateByKey,
  type SiteTemplateKey,
} from '../templates';

const EXPECTED_KEYS: SiteTemplateKey[] = ['empty', 'house', 'office', 'factory'];
const WALL_ID = /^site-wall-\d+$/;
const OBSTACLE_ID = /^site-obstacle-\d+$/;

describe('空间模板（Issue #12）', () => {
  it('登记了 empty / house / office / factory 四个模板，默认是空白', () => {
    expect(SITE_TEMPLATES.map((template) => template.key)).toEqual(EXPECTED_KEYS);
    expect(DEFAULT_SITE_TEMPLATE_KEY).toBe('empty');
    expect(siteTemplateByKey('empty').key).toBe('empty');
  });

  it('每个模板的 site 都能通过 schema 校验（含 id 唯一、材质/kind 在枚举内）', () => {
    for (const template of SITE_TEMPLATES) {
      const scenario = { ...buildEmptyScenario(), site: template.build() };
      const result = validateScenario(scenario);
      expect(result.ok ? [] : result.errors).toEqual([]);
    }
  });

  it('面积 = 长 × 宽；empty 为 0，其余模板有可用的墙体与障碍物', () => {
    for (const template of SITE_TEMPLATES) {
      expect(template.areaM2).toBe(template.widthM * template.depthM);
      const site = template.build();
      if (template.key === 'empty') {
        expect(template.widthM).toBe(0);
        expect(site.walls).toEqual([]);
        expect(site.obstacles).toEqual([]);
      } else {
        expect(template.widthM).toBeGreaterThan(0);
        expect(template.depthM).toBeGreaterThan(0);
        expect(site.walls.length).toBeGreaterThanOrEqual(4);
        expect(site.obstacles.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('所有积木落在 footprint 内、id 唯一且符合 site-wall-N / site-obstacle-N 约定', () => {
    for (const template of SITE_TEMPLATES) {
      const { widthM, depthM } = template;
      const site = template.build();
      const ids = [
        ...site.walls.map((wall) => wall.id),
        ...site.obstacles.map((item) => item.id),
      ];
      expect(new Set(ids).size).toBe(ids.length);

      for (const wall of site.walls) {
        expect(wall.id).toMatch(WALL_ID);
        expect(wall.heightM).toBeGreaterThan(0);
        expect(wall.thicknessM).toBeGreaterThan(0);
        expect(SITE_MATERIAL_IDS).toContain(wall.material);
        for (const point of [wall.a, wall.b]) {
          expect(point.x).toBeGreaterThanOrEqual(0);
          expect(point.z).toBeGreaterThanOrEqual(0);
          expect(point.x).toBeLessThanOrEqual(widthM);
          expect(point.z).toBeLessThanOrEqual(depthM);
        }
      }

      for (const item of site.obstacles) {
        expect(item.id).toMatch(OBSTACLE_ID);
        expect(item.kind in SITE_OBSTACLE_KIND_LABEL).toBe(true);
        expect(SITE_MATERIAL_IDS).toContain(item.material);
        expect(item.widthM).toBeGreaterThan(0);
        expect(item.depthM).toBeGreaterThan(0);
        expect(item.heightM).toBeGreaterThan(0);
        // 轴对齐盒子整体落在 footprint 内（x/z 是中心）
        expect(item.x - item.widthM / 2).toBeGreaterThanOrEqual(0);
        expect(item.x + item.widthM / 2).toBeLessThanOrEqual(widthM);
        expect(item.z - item.depthM / 2).toBeGreaterThanOrEqual(0);
        expect(item.z + item.depthM / 2).toBeLessThanOrEqual(depthM);
      }
    }
  });

  it('每次构建都返回独立对象：改一份模板不会污染下一次应用', () => {
    const first = buildSiteTemplate('house');
    const second = buildSiteTemplate('house');
    expect(first).not.toBe(second);
    expect(first.walls[0]).not.toBe(second.walls[0]);
    expect(first.walls[0]!.a).not.toBe(second.walls[0]!.a);
    first.walls[0]!.material = 'metal';
    first.walls.pop();
    expect(buildSiteTemplate('house').walls[0]!.material).toBe('drywall');
    expect(buildSiteTemplate('house').walls.length).toBe(second.walls.length);
  });
});
