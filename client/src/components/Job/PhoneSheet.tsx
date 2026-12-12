import React from 'react';
import type { JobData } from './useJobData';
import type { MeasurementSystem } from '../../utils/measurements';

// 021 — filled in by a later task.
export default function PhoneSheet(props: { job: JobData; system: MeasurementSystem; ticks?: unknown; busy?: boolean }) {
  return <p className="py-6 text-[16px]">{props.job.rows.length} cut sizes.</p>;
}
