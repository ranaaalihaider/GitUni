# Interpreting GitUni analysis 1.2

Extractor 1.2.0 and evaluator 1.1.0 change the measured population and the way several values are computed. Rerun analysis to create a new graph. Existing snapshots retain their original measurements. For a meaningful comparison, analyze both commits with the same extractor and configuration.

## Scope

- Directories named `fixtures` and `__fixtures__` are treated as test data. Their source files are recorded as skipped and excluded from the product graph, schemas and configuration discovery. Scanning a fixture as the root still works. The credential scanner continues checking test and fixture content. Projects that put live code in these directories can lose coverage.
- The graph retains test and configuration files for inspection. Production coupling, cycles and complexity exclude them. A file with no detected incoming dependency is a candidate for review. Dynamic loading, external consumers and custom entry points can be invisible to static analysis.
- TypeScript aliases use the declaring configuration directory unless a base URL applies. The resolver uses discovered source files. It does not implement every bundler plugin, package export condition or project reference.
- For unresolved runtime URLs the engine reports uncertainty. An outbound HTTP request does not establish a dependency on a local API route.

## Measurements

| Measurement | Definition |
| --- | --- |
| Mean cyclomatic and cognitive complexity | Sum of function scores divided by the number of implemented functions. Nested functions have their own scores. Cognitive complexity uses GitUni's AST rules. |
| Maintainability | Normalized Microsoft formula applied to estimated Halstead volume, complexity and source lines. Function estimates are weighted by source lines within each file. The repository shows the mean of file estimates. |
| Density | Unique directed production file pairs divided by n(n−1). Type-only edges, self-links and auxiliary nodes are excluded. Fewer than two files gives zero. |
| Dependency chain | Maximum edge count in the static runtime import graph after contracting strongly connected components. |
| Folder abstractness | Top-level interfaces and abstract classes divided by top-level classes and interfaces. |
| Folder instability | Distinct outgoing neighbor folders divided by incoming plus outgoing neighbor counts. Same-folder imports are excluded. Folders with undefined abstractness or instability are omitted. |
| Layer violations | Flagged dependency edges divided by counted dependency edges. A file-level mixed-handler finding does not count as an extra edge. |
| Quality grade | GitUni's weighted rubric. Unavailable graph ratios receive zero weight. The evaluator normalizes active weights before rounding the total and clamps the final score to 1–100. A score is not a security assessment. |

The architecture overview groups large tiers by subsystem and shows representative links. Use the dependency graph for individual file evidence.

## References

The [TypeScript module reference](https://www.typescriptlang.org/docs/handbook/modules/reference.html) describes path aliases and extension substitution. The [Microsoft maintainability index](https://learn.microsoft.com/en-us/visualstudio/code-quality/code-metrics-maintainability-index-range-and-meaning), [NetworkX density definition](https://networkx.org/documentation/stable/reference/generated/networkx.classes.function.density.html) and [JDepend metrics](https://github.com/clarkware/jdepend/blob/master/docs/JDepend.html) provide the underlying formulas. GitUni adapts package concepts to source folders and uses its own thresholds, weights and aggregation rules.
