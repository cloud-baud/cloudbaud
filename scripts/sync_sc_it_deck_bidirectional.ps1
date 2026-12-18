param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('pull', 'push')]
  [string]$Direction,
  [Parameter(Mandatory = $false)]
  [string]$PayloadPath = '',
  [Parameter(Mandatory = $false)]
  [string]$OneDrivePath = 'D:\Users\Jishn\OneDrive - Seattle Colleges\Seattle Technical BYOC Bootcamps - IT Alignment Briefing (3).pptx',
  [Parameter(Mandatory = $false)]
  [string]$MatchName = 'Seattle Technical BYOC Bootcamps - IT Alignment Briefing (3).pptx',
  [Parameter(Mandatory = $false)]
  [string]$DestDir = 'd:\repos\cloudbaud.com\public\decks\sc-it-alignment-briefing'
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $DestDir)) {
  [void](New-Item -ItemType Directory -Path $DestDir -Force)
}
$localPptx = Join-Path $DestDir 'Seattle-Technical-BYOC-Bootcamps-IT-Alignment-Briefing.pptx'
$localPdf = Join-Path $DestDir 'Seattle-Technical-BYOC-Bootcamps-IT-Alignment-Briefing.pdf'

$ppt = $null
$pres = $null
$wasAlreadyOpen = $false
$ownedPptApp = $false

try {
  try {
    $ppt = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application')
  } catch {
    $ppt = $null
  }

  $matchBase = [System.IO.Path]::GetFileName($OneDrivePath)
  if ($ppt -ne $null) {
    foreach ($p in $ppt.Presentations) {
      $pName = [string]$p.Name
      $pFull = [string]$p.FullName
      if (
        ($MatchName -and ($pFull -like "*$MatchName*" -or $pName -eq $MatchName)) -or
        ($pFull -eq $OneDrivePath) -or
        ($matchBase -and $MatchName -ne 'NONEXISTENT_SO_OPEN_COPY' -and $pName -eq $matchBase)
      ) {
        $pres = $p
        $wasAlreadyOpen = $true
        break
      }
    }
  }

  if ($pres -eq $null) {
    if (-not (Test-Path -LiteralPath $OneDrivePath)) {
      throw "OneDrive presentation not found: $OneDrivePath"
    }
    if ($ppt -eq $null) {
      $ppt = New-Object -ComObject PowerPoint.Application
      $ownedPptApp = $true
    }
    $pres = $ppt.Presentations.Open($OneDrivePath, $false, $false, $false)
    $wasAlreadyOpen = $false
  }

  if ($Direction -eq 'pull') {
    $pres.SaveCopyAs($localPptx)

    $count = $pres.Slides.Count
    for ($i = 1; $i -le $count; $i++) {
      $s = $pres.Slides.Item($i)
      $pngPath = Join-Path $DestDir ('slide-{0:D2}.png' -f $i)
      $s.Export($pngPath, 'PNG', 1920, 1080)
      [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($s)
    }

    Get-ChildItem -LiteralPath $DestDir -Filter 'slide-*.png' | ForEach-Object {
      if ($_.Name -match '^slide-(\d+)\.png$') {
        $num = [int]$Matches[1]
        if ($num -gt $count) {
          Remove-Item -LiteralPath $_.FullName -Force
        }
      }
    }

    $pdfPres = $ppt.Presentations.Open($localPptx, $true, $false, $false)
    try {
      $pdfPres.SaveAs($localPdf, 32)
    } finally {
      $pdfPres.Close()
      [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($pdfPres)
    }

    Write-Host ("Pulled {0} slides (wasAlreadyOpen={1}) to local mirror." -f $count, $wasAlreadyOpen)
    exit 0
  }

  # Direction -eq 'push'
  if ([string]::IsNullOrWhiteSpace($PayloadPath) -or -not (Test-Path -LiteralPath $PayloadPath)) {
    throw "PayloadPath is required for push direction: $PayloadPath"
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

  $deleteHidden = @()
  if ($payload.deleteHiddenSlides) {
    foreach ($item in $payload.deleteHiddenSlides) {
      try {
        $idx = [int]$item
        if ($idx -gt 0 -and -not ($deleteHidden -contains $idx)) {
          $deleteHidden += $idx
        }
      } catch {}
    }
  }

  $origCount = $pres.Slides.Count
  $allSlideKeys = @($editsBySlide.Keys + $notesBySlide.Keys | Select-Object -Unique)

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

  # 4. Delete hidden slides if requested (always keep at least 1 slide)
  $deletedCount = 0
  if ($deleteHidden.Count -gt 0) {
    foreach ($hIdx in $deleteHidden) {
      if ($hIdx -ge 1 -and $hIdx -le $origCount -and $pres.Slides.Count -gt 1) {
        $targetSlide = $pres.Slides.FindBySlideID($slideIdByOrigIdx[$hIdx])
        $targetSlide.Delete()
        [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($targetSlide)
        $deletedCount += 1
      }
    }
  }

  # 5. Save back to SharePoint / OneDrive
  $pres.Save()

  # 6. Mirror locally to PPTX, PNGs, and PDF
  $pres.SaveCopyAs($localPptx)

  $finalCount = $pres.Slides.Count
  for ($i = 1; $i -le $finalCount; $i++) {
    $sObj = $pres.Slides.Item($i)
    $pngPath = Join-Path $DestDir ('slide-{0:D2}.png' -f $i)
    $sObj.Export($pngPath, 'PNG', 1920, 1080)
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($sObj)
  }

  Get-ChildItem -LiteralPath $DestDir -Filter 'slide-*.png' | ForEach-Object {
    if ($_.Name -match '^slide-(\d+)\.png$') {
      $num = [int]$Matches[1]
      if ($num -gt $finalCount) {
        Remove-Item -LiteralPath $_.FullName -Force
      }
    }
  }

  $pdfPres = $ppt.Presentations.Open($localPptx, $true, $false, $false)
  try {
    $pdfPres.SaveAs($localPdf, 32)
  } finally {
    $pdfPres.Close()
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($pdfPres)
  }

  Write-Host ("Pushed edits={0}, reordered={1}, deleted={2} (wasAlreadyOpen={3}) -> SharePoint/OneDrive & local mirror." -f $allSlideKeys.Count, $didReorder, $deletedCount, $wasAlreadyOpen)
} finally {
  if ($pres -ne $null) {
    if (-not $wasAlreadyOpen) {
      try { $pres.Close() } catch {}
    }
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($pres)
  }
  if ($ppt -ne $null) {
    if ($ownedPptApp) {
      try { $ppt.Quit() } catch {}
    }
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt)
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
