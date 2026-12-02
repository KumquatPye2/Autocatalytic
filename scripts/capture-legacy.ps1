param(
  [string]$AssemblyPath = 'D:\Autocatalytic\bin\CatalyticNetwork.dll',
  [string]$OutputPath = (Join-Path $PSScriptRoot '..\tests\legacy-fixtures.json')
)
$ErrorActionPreference = 'Stop'
# Read-only calls into the original DLL. Only the requested fixture output is written.
$assembly = [System.Reflection.Assembly]::LoadFile((Resolve-Path -LiteralPath $AssemblyPath).Path)
$type = $assembly.GetType('CatalyticNetwork.Set')
$cases = @(
  @{ length = 2; probability = 0.0; seed = 0 },
  @{ length = 2; probability = 0.08; seed = 1 },
  @{ length = 2; probability = 0.08; seed = 2 },
  @{ length = 2; probability = 0.08; seed = 3 },
  @{ length = 2; probability = 0.08; seed = 42 },
  @{ length = 2; probability = 0.08; seed = 2147483647 },
  @{ length = 2; probability = 0.3; seed = 1234 },
  @{ length = 2; probability = 1.0; seed = 19 },
  @{ length = 3; probability = 0.08; seed = 91 },
  @{ length = 4; probability = 0.03; seed = 7 }
)
$fixtures = foreach ($parameters in $cases) {
  $model = [Activator]::CreateInstance($type, [object[]]@([int]$parameters.length, [double]$parameters.probability, [Random]::new([int]$parameters.seed)))
  $snapshots = @()
  for ($step = 0; $step -le 3; $step++) {
    # Serialize immediately so later mutation of Realized cannot alter previous snapshots.
    $snapshot = [ordered]@{
      Chemicals = @($model.Chemicals)
      ChemicalHistory = @($model.ChemicalHistory)
      Reactions = @($model.Reactions)
      IsAutocatalytic = $model.IsAutocatalytic
      AnyUnrealized = $model.AnyUnrealized
    } | ConvertTo-Json -Depth 30 -Compress | ConvertFrom-Json
    $snapshots += $snapshot
    if ($step -eq 3 -or $model.Chemicals.Count -gt 40 -or !$model.AnyUnrealized) { break }
    $model.PerformReactions()
  }
  [ordered]@{ parameters = $parameters; snapshots = $snapshots }
}
$record = [ordered]@{
  provenance = 'Captured from the original CatalyticNetwork.dll using seeded System.Random; see scripts/capture-legacy.ps1.'
  assemblySha256 = (Get-FileHash -LiteralPath $AssemblyPath -Algorithm SHA256).Hash.ToLowerInvariant()
  cases = @($fixtures)
}
$record | ConvertTo-Json -Depth 40 | Set-Content -LiteralPath $OutputPath -Encoding utf8NoBOM
Write-Output ('Captured ' + $fixtures.Count + ' legacy experiments to ' + $OutputPath)
