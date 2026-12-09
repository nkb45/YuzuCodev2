export interface GridPanel {
  id: string;
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
  widgetIds: string[];
  activeWidgetId: string;
}

export type JudgeVerdict = 'AC' | 'WA' | 'TLE' | 'RE' | 'CE' | 'PENDING' | 'ERR';

export interface TestCaseResult {
  testCaseId: string;
  testCaseName: string;
  verdict: JudgeVerdict;
  actualOutput: string;
  expectedOutput: string;
  stderr: string;
  compileOutput: string;
  executionTimeMs: number;
  memoryUsageKb: number;
  exitCode: number | null;
}

export interface WidgetCatalogItemLike {
  name: string;
  description: string;
}
