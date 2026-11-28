#!/usr/bin/env node
import { Command } from 'commander';
import { runAnalyzeCommand } from './commands/analyze.ts';
import { runCompareCommand } from './commands/compare.ts';

export function buildCliProgram(): Command {
  const program = new Command();

  program
    .name('bundlescope')
    .description(
      'BundleScope — Understand every byte in your build.\nAnalyze static frontend build assets with real Gzip/Brotli compression, build metadata parsing, comparison, and performance budgets.',
    )
    .version('1.0.0');

  program
    .command('analyze')
    .description('Analyze a local build output directory (e.g. ./dist)')
    .argument('<directory>', 'Path to the build directory to inspect')
    .option('-f, --format <format>', 'Output format: table, json, or markdown', 'table')
    .option('-o, --out <file>', 'Write formatted output to a file')
    .option('-c, --compare <baseline>', 'Path to a previous BundleScope JSON snapshot to compare against')
    .option('-b, --budget <budgetFile>', 'Path to a performance budget JSON configuration file')
    .option('-n, --name <buildName>', 'Custom display name for this build')
    .action(async (directory: string, options) => {
      try {
        const result = await runAnalyzeCommand(directory, options);
        if (options.out) {
          console.log(`Report written to ${options.out}`);
        } else {
          console.log(result.output);
        }
        if (result.exitCode !== 0) {
          process.exitCode = result.exitCode;
        }
      } catch (err) {
        console.error(`Error: ${(err as Error).message}`);
        process.exitCode = 1;
      }
    });

  program
    .command('compare')
    .description('Compare two BundleScope JSON snapshots (baseline vs current)')
    .argument('<baseline>', 'Path to baseline JSON snapshot')
    .argument('<current>', 'Path to current JSON snapshot')
    .option('-f, --format <format>', 'Output format: table, json, or markdown', 'table')
    .option('-o, --out <file>', 'Write formatted comparison to a file')
    .action(async (baseline: string, current: string, options) => {
      try {
        const result = await runCompareCommand(baseline, current, options);
        if (options.out) {
          console.log(`Comparison report written to ${options.out}`);
        } else {
          console.log(result.output);
        }
      } catch (err) {
        console.error(`Error: ${(err as Error).message}`);
        process.exitCode = 1;
      }
    });

  return program;
}

const isDirectExecution =
  process.argv[1] &&
  (process.argv[1].endsWith('src/cli/index.ts') ||
    process.argv[1].endsWith('src\\cli\\index.ts') ||
    process.argv[1].endsWith('bundlescope'));

if (isDirectExecution) {
  const program = buildCliProgram();
  program.parseAsync(process.argv);
}
