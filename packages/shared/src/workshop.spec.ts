import { describe, expect, it } from 'vitest';
import {
  changedMeasures,
  createMeasurementSchema,
  workshopStepOf,
} from './workshop.js';

const clientOperationId = '6f1e1e6e-7c1c-4a7e-9a4a-0d7d5d3f1c11';
const valid = (measures: unknown) =>
  createMeasurementSchema.safeParse({ clientOperationId, measures }).success;

describe('workshop (ADR-087)', () => {
  it('takes centimetres, by half', () => {
    expect(valid({ shoulders: 44, chest: 102.5 })).toBe(true);
    expect(valid({ shoulders: 44.2 })).toBe(false);
    expect(valid({ shoulders: 0 })).toBe(false);
    expect(valid({ shoulders: 301 })).toBe(false);
    expect(valid({ shoulders: '44' })).toBe(false);
    expect(valid({ nose: 4 })).toBe(false);
  });

  it('refuses a measurement without a measure', () => {
    expect(valid({})).toBe(false);
  });

  it('says what changed since the last time', () => {
    expect(
      changedMeasures(
        { shoulders: 44, waist: 86 },
        { shoulders: 44, waist: 88, hips: 110 },
      ),
    ).toEqual(['waist', 'hips']);
  });

  it('reads the step from the status of the order', () => {
    expect(workshopStepOf('received', null)).toBe('measures');
    expect(workshopStepOf('in_preparation', null)).toBe('cutting');
    expect(workshopStepOf('in_preparation', 'sewing')).toBe('sewing');
    // Left by an older version of the API: not read.
    expect(workshopStepOf('ready', 'sewing')).toBe('ready');
    expect(workshopStepOf('delivered', null)).toBeNull();
    expect(workshopStepOf('to_confirm', null)).toBeNull();
  });
});
