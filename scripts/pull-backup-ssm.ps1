<#
.SYNOPSIS
  Zero-SSH PostgreSQL backup pull from AWS EC2 via AWS Systems Manager (SSM).
.DESCRIPTION
  Triggers scripts/ec2-backup.sh on EC2 and streams the latest gzipped SQL dump
  over AWS SSM into ./backups/ on your local Windows machine ($0 cost, port 22 stays closed).
.EXAMPLE
  .\scripts\pull-backup-ssm.ps1 -InstanceId "i-0045743c0f1c2dda4" -Region "ap-southeast-2"
#>

param(
  [string]$InstanceId = "i-0045743c0f1c2dda4",
  [string]$Region = "ap-southeast-2",
  [string]$OutputDir = ".\backups"
)

$ErrorActionPreference = "Stop"
$AwsExe = "C:\Program Files\Amazon\AWSCLIV2\aws.exe"
if (-not (Test-Path $AwsExe)) {
  $AwsExe = "aws"
}

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$tempJson = Join-Path $env:TEMP "ddc-ssm-backup-params.json"
$remoteCmd = @'
su - ubuntu -c 'cd /home/ubuntu/ding-dang-crochet && sh scripts/ec2-backup.sh >/dev/null && LATEST=$(ls -t /home/ubuntu/backups/ding-dang-crochet/db_*.sql.gz | head -n 1) && base64 -w 0 "$LATEST"'
'@
$paramsObj = @{
  commands = @($remoteCmd)
}
$paramsObj | ConvertTo-Json -Depth 3 | Set-Content -Path $tempJson -Encoding ASCII

Write-Host "[SSM] Triggering PostgreSQL backup on EC2 ($InstanceId)..." -ForegroundColor Cyan
$cmdId = & $AwsExe ssm send-command `
  --instance-ids $InstanceId `
  --region $Region `
  --document-name "AWS-RunShellScript" `
  --parameters "file://$tempJson" `
  --query "Command.CommandId" `
  --output text

if (-not $cmdId) {
  throw "Failed to start SSM backup command."
}

Write-Host "[SSM] Waiting for command $cmdId to finish..." -ForegroundColor Cyan
& $AwsExe ssm wait command-executed --command-id $cmdId --instance-id $InstanceId --region $Region

$b64 = & $AwsExe ssm get-command-invocation `
  --command-id $cmdId `
  --instance-id $InstanceId `
  --region $Region `
  --query "StandardOutputContent" `
  --output text

Remove-Item -Path $tempJson -Force -ErrorAction SilentlyContinue

$cleanB64 = ($b64 -replace "\s", "")
if ([string]::IsNullOrWhiteSpace($cleanB64)) {
  throw "SSM returned empty backup payload."
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$outFile = Join-Path $OutputDir "db_${timestamp}.sql.gz"
[System.IO.File]::WriteAllBytes($outFile, [System.Convert]::FromBase64String($cleanB64))

$sizeKB = [Math]::Round((Get-Item $outFile).Length / 1KB, 2)
Write-Host "[OK] Saved local PostgreSQL backup: $outFile ($sizeKB KB)" -ForegroundColor Green
