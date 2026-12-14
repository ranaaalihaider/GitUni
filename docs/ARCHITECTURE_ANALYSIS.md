# Architecture checks in GitUni 1.3

The worker and public analyzer use the same rules. Analyze a new snapshot to apply them. Older snapshots retain the original graph. Use the same extractor version and policy when comparing commits.

## Reading results

| Result | How to interpret it |
| --- | --- |
| Rule violation | The analyzer found direct evidence of a prohibited relationship, such as a client import of a server-only module, or a dependency forbidden by an explicit repository rule. |
| Needs review | The relationship depends on an inferred boundary, an estimated role or a convention. Inspect the source before deciding whether to change the code. |
| Informational | A measurement or notice, including an invalid repository configuration. |

Severity describes impact. The estimated flag describes confidence. The graph and scorecard count flagged dependencies including reviews. The findings list can also contain file-level items such as a handler with mixed responsibilities. Those items do not add another dependency to the score. One source, target and rule produces one finding even if both an import and a call provide evidence.

The layered and API overviews combine parallel connections between grouped subsystems. The label describes a representative relationship. The inspector retains the underlying edge IDs and shows a bounded list of source locations. Use file detail or expand a group for individual relationships. System architecture is a summary with representative connections.

## Optional repository policy

Add a `gituni.architecture` object to the root `package.json`. This example uses fictional paths.

```json
{
  "gituni": {
    "architecture": {
      "entryPoints": ["services/mail/src/start.ts"],
      "compositionRoots": ["apps/shop/src/features/dashboard/"],
      "featurePublicPaths": ["apps/shop/src/features/cart/public.ts"],
      "featureBoundaries": "infer",
      "serverComponentData": "allow"
    }
  }
}
```

Paths are case-sensitive, relative to the repository root and use forward slashes. A trailing slash matches a directory prefix. Other paths match one file. Each list defaults to empty and accepts up to 100 paths of at most 300 characters. Wildcards and parent traversal are unsupported. An invalid policy in a readable manifest produces an `AR-CONFIG` notice and the analyzer uses defaults. The policy is validated separately for every repository and contributes to the configuration hash. GitUni does not execute a repository's configuration or scripts.

| Option | Behavior |
| --- | --- |
| `entryPoints` | Adds executable entry points beyond package scripts and framework conventions. |
| `compositionRoots` | Allows the specified sources to reference other features' internal files. |
| `featurePublicPaths` | Identifies additional public targets, beyond the feature's top-level index or barrel. |
| `featureBoundaries` | The default `infer` recognizes a module rendering components from at least two other features. This applies only to those render and import pairs. Other private cross-feature dependencies need review. With `strict`, private dependencies are violations unless explicitly allowed. |
| `serverComponentData` | The default `allow` permits data dependencies from detected server-rendered components. Use `review` to request inspection or `forbid` to enforce a separate service layer. |

Feature exceptions do not disable direct client database checks, server-only module checks or the credential scanner. Type-only imports and recognized server action references do not count as runtime layer violations. File-level server directives, static form references and bound actions are supported. Arbitrary runtime indirection, custom bundler conventions and indirect database factories can still require manual inspection.
