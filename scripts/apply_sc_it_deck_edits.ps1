param(
  [Parameter(Mandatory = $true)]
  [string]$PayloadPath,
  [Parameter(Mandatory = $false)]
  [string]$OutputPptxPath = ''
)

$ErrorActionPreference = 'Stop'
$destDir = 'd:\repos\cloudbaud.com\public\decks\sc-it-alignment-briefing'
$pptxPath = Join-Path $destDir 'Seattle-Technical-BYOC-Bootcamps-IT-Alignment-Briefing.pptx'
$pdfPath = Join-Path $destDir 'Seattle-Technical-BYOC-Bootcamps-IT-Alignment-Briefing.pdf'

if (-not (Test-Path -LiteralPath $PayloadPath)) {
  throw "PayloadPath not found: $PayloadPath"
}

$rawJson = Get-Content -LiteralPath $PayloadPath -Raw -Encoding UTF8
$payload = $rawJson | ConvertFrom-Json

$editsBySlide = @{}
if ($payload.editsBySlide) {
  foreach ($prop in $payload.editsBySlide.PSObject.Properties) {
    $editsBySlide[$prop.Name] = $prop.Value
  }
}

$notesBySlide = @{}
if ($payload.notesBySlide) {
  foreach ($prop in $payload.notesBySlide.PSObject.Properties) {
    $notesBySlide[$prop.Name] = $prop.Value
  }
}

$requestedOrder = @()
if ($payload.slideOrder) {
  foreach ($item in $payload.slideOrder) {
    try {
      $idx = [int]$item
      if ($idx -gt 0 -and -not ($requestedOrder -contains $idx)) {
        $requestedOrder += $idx
      }
    } catch {}
  }
}

$requestedHidden = @()
if ($payload.hiddenSlides) {
  foreach ($item in $payload.hiddenSlides) {
    try {
      $idx = [int]$item
      if ($idx -gt 0 -and -not ($requestedHidden -contains $idx)) {
        $requestedHidden += $idx
      }
    } catch {}
  }
}

$isExportMode = -not [string]::IsNullOrWhiteSpace($OutputPptxPath)
$hasOrderOverride = $false
if ($requestedOrder.Count -gt 0) {
  for ($i = 0; $i -lt $requestedOrder.Count; $i++) {
    if ($requestedOrder[$i] -ne ($i + 1)) {
      $hasOrderOverride = $true
      break
    }
  }
}

$allSlideKeys = @($editsBySlide.Keys + $notesBySlide.Keys | Select-Object -Unique)
$hasAnyChange = ($allSlideKeys.Count -gt 0) -or $hasOrderOverride -or ($isExportMode -and $requestedHidden.Count -gt 0)

if (-not $hasAnyChange) {
  if ($isExportMode) {
    Copy-Item -LiteralPath $pptxPath -Destination $OutputPptxPath -Force
    Write-Host "Copied unmodified canonical PPTX to $OutputPptxPath"
  } else {
    Write-Host 'No slide edits, notes, or reorder to apply.'
  }
  exit 0
}

$targetPptx = $pptxPath
if ($isExportMode) {
  Copy-Item -LiteralPath $pptxPath -Destination $OutputPptxPath -Force
  $targetPptx = $OutputPptxPath
}

$ppt = $null
$pres = $null
try {
  $ppt = New-Object -ComObject PowerPoint.Application
  $pres = $ppt.Presentations.Open($targetPptx, $false, $false, $false)

  $origCount = $pres.Slides.Count

  # 1. Apply inline text & speaker note edits FIRST using original 1-based slide indices
  foreach ($slideKey in $allSlideKeys) {
    $slideIdx = [int]$slideKey
    if ($slideIdx -lt 1 -or $slideIdx -gt $origCount) { continue }
    $slide = $pres.Slides.Item($slideIdx)

    if ($editsBySlide.ContainsKey($slideKey)) {
      $blockEdits = $editsBySlide[$slideKey]
      foreach ($bProp in $blockEdits.PSObject.Properties) {
        $blockId = $bProp.Name
        $newText = ([string]$bProp.Value) -replace "\r?\n", "`r"
        if ($blockId -match '^table:(.+):r(\d+):c(\d+)$') {
          $tblName = $Matches[1]
          $rowIdx = [int]$Matches[2]
          $colIdx = [int]$Matches[3]
          foreach ($sh in $slide.Shapes) {
            if ($sh.Name -eq $tblName -and $sh.HasTable) {
              $sh.Table.Cell($rowIdx, $colIdx).Shape.TextFrame.TextRange.Text = $newText
              break
            }
          }
        } else {
          foreach ($sh in $slide.Shapes) {
            if ($sh.Name -eq $blockId -and $sh.HasTextFrame) {
              $sh.TextFrame.TextRange.Text = $newText
              break
            }
          }
        }
      }
    }

    if ($notesBySlide.ContainsKey($slideKey)) {
      $newNotes = ([string]$notesBySlide[$slideKey]) -replace "\r?\n", "`r"
      foreach ($nsh in $slide.NotesPage.Shapes) {
        if ($nsh.Type -eq 14 -and $nsh.PlaceholderFormat.Type -eq 2 -and $nsh.HasTextFrame) {
          $nsh.TextFrame.TextRange.Text = $newNotes
          break
        }
      }
    }

    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($slide)
  }

  # 2. Snapshot original index -> immutable SlideID before moving or deleting slides
  $slideIdByOrigIdx = @{}
  for ($i = 1; $i -le $origCount; $i++) {
    $sObj = $pres.Slides.Item($i)
    $slideIdByOrigIdx[$i] = $sObj.SlideID
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($sObj)
  }

  # 3. Apply custom slide order if different from 1..origCount
  $finalOrder = @()
  foreach ($origIdx in $requestedOrder) {
    if ($origIdx -ge 1 -and $origIdx -le $origCount -and -not ($finalOrder -contains $origIdx)) {
      $finalOrder += $origIdx
    }
  }
  for ($i = 1; $i -le $origCount; $i++) {
    if (-not ($finalOrder -contains $i)) {
      $finalOrder += $i
    }
  }

  $didReorder = $false
  for ($i = 0; $i -lt $origCount; $i++) {
    if ($finalOrder[$i] -ne ($i + 1)) {
      $didReorder = $true
      break
    }
  }

  if ($didReorder) {
    for ($pos = 1; $pos -le $finalOrder.Count; $pos++) {
      $origIdx = $finalOrder[$pos - 1]
      $targetSlide = $pres.Slides.FindBySlideID($slideIdByOrigIdx[$origIdx])
      $targetSlide.MoveTo($pos)
      [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($targetSlide)
    }
  }

  # 4. In export mode only, delete hidden slides (keeping at least 1 slide)
  $deletedCount = 0
  if ($isExportMode -and $requestedHidden.Count -gt 0) {
    foreach ($hIdx in $requestedHidden) {
      if ($hIdx -ge 1 -and $hIdx -le $origCount -and $pres.Slides.Count -gt 1) {
        $targetSlide = $pres.Slides.FindBySlideID($slideIdByOrigIdx[$hIdx])
        $targetSlide.Delete()
        [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($targetSlide)
        $deletedCount += 1
      }
    }
  }

  # 5. Save and export assets according to mode
  if ($isExportMode) {
    $pres.Save()
    Write-Host "Exported PPTX to $OutputPptxPath (edits=$($allSlideKeys.Count), reordered=$didReorder, deleted=$deletedCount)."
  } else {
    if ($didReorder) {
      $finalCount = $pres.Slides.Count
      for ($i = 1; $i -le $finalCount; $i++) {
        $pngPath = Join-Path $destDir ("slide-{0:D2}.png" -f $i)
        $sObj = $pres.Slides.Item($i)
        $sObj.Export($pngPath, 'PNG', 1920, 1080)
        [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($sObj)
      }
    } else {
      foreach ($slideKey in $allSlideKeys) {
        $slideIdx = [int]$slideKey
        if ($slideIdx -lt 1 -or $slideIdx -gt $pres.Slides.Count) { continue }
        $pngPath = Join-Path $destDir ("slide-{0:D2}.png" -f $slideIdx)
        $sObj = $pres.Slides.Item($slideIdx)
        $sObj.Export($pngPath, 'PNG', 1920, 1080)
        [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($sObj)
      }
    }

    $pres.Save()
    $pres.SaveAs($pdfPath, 32)
    Write-Host "Synced edits to $($allSlideKeys.Count) slide(s) (reordered=$didReorder), saved PPTX and PDF."
  }
} finally {
  if ($pres -ne $null) { $pres.Close(); [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($pres) }
  if ($ppt -ne $null) { $ppt.Quit(); [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
