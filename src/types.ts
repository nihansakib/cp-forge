export type Verdict =
  | 'AC' // accepted
  | 'WA' // wrong answer
  | 'TLE' // time limit exceeded
  | 'RE' // runtime error
  | 'MLE' // memory limit exceeded
  | 'OLE' // output limit exceeded
  | 'CE' // compilation error
  | 'RAN' // ran fine, no expected output to compare with
  | 'RUNNING'
  | 'PENDING'
  | 'SKIP';

/** custom: the problem's own checker program (<name>__checker.cpp). */
export type CheckerMode = 'token' | 'nocase' | 'exact' | 'float' | 'custom';

export interface TestCase {
  id: string;
  input: string;
  /** Expected output. Empty = just run and show the output. */
  output: string;
  /** True for samples that came from the problem statement. */
  sample?: boolean;
}

export interface ProblemData {
  version: 1;
  name: string;
  url?: string;
  group?: string;
  /** milliseconds */
  timeLimit?: number;
  /** megabytes */
  memoryLimit?: number;
  interactive?: boolean;
  checker?: CheckerMode;
  tests: TestCase[];
  /** Result of the last Run All: AC when every test passed, otherwise the first failing verdict. */
  lastVerdict?: string;
  /** When the problem arrived (contest timer). */
  receivedAt?: number;
  /** The biggest size in the constraints (complexity hint); null = the statement had none. */
  complexity?: { name: string; bound: number } | null;
}

export interface TestResult {
  verdict: Verdict;
  stdout: string;
  stderr: string;
  timeMs?: number;
  memKB?: number;
  exitCode?: number | null;
  signal?: string | null;
  /** Human readable explanation (runtime error cause, TLE details, ...) */
  message?: string;
  /** Indexes of received-output lines that differ from the expected output. */
  diff?: number[];
  /** Interactive problems: the conversation, "> " lines from the solution, "< " from the interactor. */
  transcript?: string;
}
