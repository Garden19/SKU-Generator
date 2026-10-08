param(
    [string]$PostgresAdminPassword,
    [string]$InstallDirectory = "C:\Program Files\SKU Server"
)

$ErrorActionPreference = "Stop"

$PostgresPort = 5432


function Write-Step {
    param(
        [string]$Message
    )

    Write-Host ""
    Write-Host "==================================================" -ForegroundColor DarkCyan
    Write-Host $Message -ForegroundColor Cyan
    Write-Host "==================================================" -ForegroundColor DarkCyan
}


function New-SafePassword {
    do {
        $bytes = New-Object byte[] 48

        $rng =
            [Security.Cryptography.RandomNumberGenerator]::Create()

        try {
            $rng.GetBytes($bytes)
        }
        finally {
            $rng.Dispose()
        }

        $password =
            [Convert]::ToBase64String($bytes) `
                -replace '[^A-Za-z0-9]', ''

    } while (
        $password.Length -lt 32 -or
        $password -notmatch '[a-z]' -or
        $password -notmatch '[A-Z]' -or
        $password -notmatch '[0-9]'
    )

    return $password.Substring(0, 32)
}


function Get-PlainTextPassword {
    param(
        [Security.SecureString]$SecurePassword
    )

    $pointer =
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR(
            $SecurePassword
        )

    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR(
            $pointer
        )
    }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR(
            $pointer
        )
    }
}


function Find-PostgresBin {
    $postgresRoot =
        "C:\Program Files\PostgreSQL"

    if (-not (Test-Path $postgresRoot)) {
        return $null
    }

    $versions =
        Get-ChildItem `
            $postgresRoot `
            -Directory `
            -ErrorAction SilentlyContinue |
        Sort-Object {
            try {
                [version]$_.Name
            }
            catch {
                [version]"0.0"
            }
        } -Descending

    foreach ($version in $versions) {
        $binPath =
            Join-Path `
                $version.FullName `
                "bin"

        $psqlPath =
            Join-Path `
                $binPath `
                "psql.exe"

        if (Test-Path $psqlPath) {
            return $binPath
        }
    }

    return $null
}


function Invoke-Psql {
    param(
        [string]$Database,
        [string]$Sql,
        [string]$Username = "postgres",
        [string]$Password
    )

    $previousPassword =
        $env:PGPASSWORD

    try {
        $env:PGPASSWORD =
            $Password

        & $script:PsqlPath `
            -h localhost `
            -p $PostgresPort `
            -U $Username `
            -d $Database `
            -v ON_ERROR_STOP=1 `
            -c $Sql

        if ($LASTEXITCODE -ne 0) {
            throw "PostgreSQL command failed."
        }
    }
    finally {
        $env:PGPASSWORD =
            $previousPassword
    }
}


function Wait-ForPostgres {
    param(
        [string]$Password,
        [int]$TimeoutSeconds = 120
    )

    $deadline =
        (Get-Date).AddSeconds(
            $TimeoutSeconds
        )

    while (
        (Get-Date) -lt $deadline
    ) {
        $previousPassword =
            $env:PGPASSWORD

        try {
            $env:PGPASSWORD =
                $Password

            $output =
                & $script:PsqlPath `
                    -h localhost `
                    -p $PostgresPort `
                    -U postgres `
                    -d postgres `
                    -tAc "SELECT 1;" `
                    2>$null

            if (
                $LASTEXITCODE -eq 0 -and
                "$output".Trim() -eq "1"
            ) {
                return $true
            }
        }
        catch {
        }
        finally {
            $env:PGPASSWORD =
                $previousPassword
        }

        Write-Host `
            "Waiting for PostgreSQL to become ready..." `
            -ForegroundColor Yellow

        Start-Sleep -Seconds 2
    }

    return $false
}


function Get-LanIpAddress {

    $configuration =
        Get-NetIPConfiguration `
            -ErrorAction SilentlyContinue |
        Where-Object {
            $_.NetAdapter.Status -eq "Up" -and
            $_.IPv4Address -and
            $_.IPv4DefaultGateway
        } |
        Sort-Object {
            $_.NetIPv4Interface.InterfaceMetric
        } |
        Select-Object -First 1

    if ($configuration) {

        $address =
            $configuration.IPv4Address |
            Where-Object {
                $_.IPAddress -ne "127.0.0.1" -and
                $_.IPAddress -notlike "169.254.*"
            } |
            Select-Object -First 1

        if ($address) {
            return $address.IPAddress
        }
    }

    $fallback =
        Get-NetIPAddress `
            -AddressFamily IPv4 `
            -ErrorAction SilentlyContinue |
        Where-Object {
            $_.IPAddress -ne "127.0.0.1" -and
            $_.IPAddress -notlike "169.254.*" -and
            $_.AddressState -eq "Preferred"
        } |
        Select-Object -First 1

    if ($fallback) {
        return $fallback.IPAddress
    }

    return $null
}


# --------------------------------------------------
# ADMIN CHECK
# --------------------------------------------------

$currentIdentity =
    [Security.Principal.WindowsIdentity]::GetCurrent()

$principal =
    New-Object `
        Security.Principal.WindowsPrincipal(
            $currentIdentity
        )

$isAdmin =
    $principal.IsInRole(
        [Security.Principal.WindowsBuiltInRole]::Administrator
    )

if (-not $isAdmin) {
    throw "This installer must be run as Administrator."
}


$sourceDirectory =
    Split-Path `
        -Parent `
        $MyInvocation.MyCommand.Path


$postgresInstaller =
    Join-Path `
        $sourceDirectory `
        "Prerequisites\postgresql-installer.exe"


# --------------------------------------------------
# POSTGRESQL
# --------------------------------------------------

Write-Step "Checking PostgreSQL"

$postgresBin =
    Find-PostgresBin


if (-not $postgresBin) {

    Write-Host `
        "PostgreSQL is not installed." `
        -ForegroundColor Yellow

    Write-Host `
        "Installing PostgreSQL..." `
        -ForegroundColor Cyan


    if (-not (Test-Path $postgresInstaller)) {
        throw `
            "The bundled PostgreSQL installer could not be found."
    }


    if (-not $PostgresAdminPassword) {
        $PostgresAdminPassword =
            New-SafePassword
    }


    $postgresArguments = @(
        "--mode",
        "unattended",

        "--unattendedmodeui",
        "minimal",

        "--enable-components",
        "server,commandlinetools",

        "--superpassword",
        $PostgresAdminPassword,

        "--servicepassword",
        $PostgresAdminPassword,

        "--serverport",
        "$PostgresPort",

        "--create_shortcuts",
        "0"
    )


    $postgresProcess =
        Start-Process `
            -FilePath $postgresInstaller `
            -ArgumentList $postgresArguments `
            -Wait `
            -PassThru


    if (
        $postgresProcess.ExitCode -ne 0
    ) {
        throw `
            "PostgreSQL installation failed with exit code $($postgresProcess.ExitCode)."
    }


    Write-Host `
        "PostgreSQL installer completed." `
        -ForegroundColor Green


    Start-Sleep -Seconds 5


    $postgresBin =
        Find-PostgresBin


    if (-not $postgresBin) {
        throw `
            "PostgreSQL installation completed, but psql.exe could not be found."
    }


    Write-Host `
        "PostgreSQL installed successfully." `
        -ForegroundColor Green
}
else {

    Write-Host `
        "Existing PostgreSQL installation found:" `
        -ForegroundColor Green

    Write-Host $postgresBin


    if (-not $PostgresAdminPassword) {

        Write-Host ""

        Write-Host `
            "The existing PostgreSQL administrator password is required." `
            -ForegroundColor Yellow


        $securePassword =
            Read-Host `
                "PostgreSQL postgres password" `
                -AsSecureString


        $PostgresAdminPassword =
            Get-PlainTextPassword `
                $securePassword
    }
}


$script:PsqlPath =
    Join-Path `
        $postgresBin `
        "psql.exe"


# --------------------------------------------------
# WAIT FOR POSTGRESQL
# --------------------------------------------------

Write-Step "Waiting for PostgreSQL"

$postgresReady =
    Wait-ForPostgres `
        -Password $PostgresAdminPassword `
        -TimeoutSeconds 120


if (-not $postgresReady) {
    throw `
        "PostgreSQL was installed, but it did not become ready within 2 minutes."
}


Write-Host `
    "PostgreSQL is ready." `
    -ForegroundColor Green


# --------------------------------------------------
# TEST POSTGRESQL
# --------------------------------------------------

Write-Step "Testing PostgreSQL"


Invoke-Psql `
    -Database "postgres" `
    -Username "postgres" `
    -Password $PostgresAdminPassword `
    -Sql "SELECT 1;"


Write-Host `
    "PostgreSQL connection successful." `
    -ForegroundColor Green


# --------------------------------------------------
# SKU APP PASSWORD
# --------------------------------------------------

Write-Step "Generating application credentials"


$skuAppPassword =
    New-SafePassword


Write-Host `
    "Application database credentials generated." `
    -ForegroundColor Green


# --------------------------------------------------
# SKU APP ROLE
# --------------------------------------------------

Write-Step "Creating PostgreSQL application account"


$escapedPassword =
    $skuAppPassword.Replace(
        "'",
        "''"
    )


$roleSql = @"
DO `$do`$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_roles
        WHERE rolname = 'sku_app'
    ) THEN
        ALTER ROLE sku_app
        WITH LOGIN
        PASSWORD '$escapedPassword';
    ELSE
        CREATE ROLE sku_app
        WITH LOGIN
        PASSWORD '$escapedPassword';
    END IF;
END
`$do`$;
"@


Invoke-Psql `
    -Database "postgres" `
    -Username "postgres" `
    -Password $PostgresAdminPassword `
    -Sql $roleSql


Write-Host `
    "sku_app account ready." `
    -ForegroundColor Green


# --------------------------------------------------
# DATABASE
# --------------------------------------------------

Write-Step "Creating SKU database"


$databaseExistsSql = @"
SELECT 1
FROM pg_database
WHERE datname = 'sku_generator';
"@


$previousPassword =
    $env:PGPASSWORD


try {

    $env:PGPASSWORD =
        $PostgresAdminPassword


    $databaseExists =
        & $script:PsqlPath `
            -h localhost `
            -p $PostgresPort `
            -U postgres `
            -d postgres `
            -tAc $databaseExistsSql
}
finally {

    $env:PGPASSWORD =
        $previousPassword
}


if (
    -not $databaseExists -or
    "$databaseExists".Trim() -ne "1"
) {

    Invoke-Psql `
        -Database "postgres" `
        -Username "postgres" `
        -Password $PostgresAdminPassword `
        -Sql "CREATE DATABASE sku_generator;"


    Write-Host `
        "Database created." `
        -ForegroundColor Green
}
else {

    Write-Host `
        "Database already exists." `
        -ForegroundColor Yellow
}


Invoke-Psql `
    -Database "postgres" `
    -Username "postgres" `
    -Password $PostgresAdminPassword `
    -Sql "GRANT CONNECT ON DATABASE sku_generator TO sku_app;"


Invoke-Psql `
    -Database "sku_generator" `
    -Username "postgres" `
    -Password $PostgresAdminPassword `
    -Sql "GRANT USAGE ON SCHEMA public TO sku_app;"


# --------------------------------------------------
# INSTALL FILES
# --------------------------------------------------

Write-Step "Installing SKU Server files"


$sourceBackend =
    Join-Path `
        $sourceDirectory `
        "Backend"


$destinationBackend =
    Join-Path `
        $InstallDirectory `
        "Backend"


if (-not (Test-Path $sourceBackend)) {
    throw `
        "Backend deployment folder could not be found."
}


if (-not (Test-Path $InstallDirectory)) {

    New-Item `
        -ItemType Directory `
        -Path $InstallDirectory `
        -Force |
    Out-Null
}


if (Test-Path $destinationBackend) {

    Remove-Item `
        $destinationBackend `
        -Recurse `
        -Force
}


Copy-Item `
    $sourceBackend `
    $destinationBackend `
    -Recurse `
    -Force


$serviceSource =
    Join-Path `
        $sourceDirectory `
        "SkuServerService.exe"


$serviceDestination =
    Join-Path `
        $InstallDirectory `
        "SkuServerService.exe"


if (-not (Test-Path $serviceSource)) {
    throw `
        "SkuServerService.exe could not be found."
}


Copy-Item `
    $serviceSource `
    $serviceDestination `
    -Force


Write-Host `
    "SKU Server files installed." `
    -ForegroundColor Green


# --------------------------------------------------
# ENVIRONMENT FILE
# --------------------------------------------------

Write-Step "Creating SKU Server configuration"


$envContent = @"
DB_HOST=localhost
DB_PORT=$PostgresPort
DB_NAME=sku_generator
DB_USER=sku_app
DB_PASSWORD=$skuAppPassword
HOST=0.0.0.0
PORT=3000
"@


$envPath =
    Join-Path `
        $destinationBackend `
        ".env"


Set-Content `
    -Path $envPath `
    -Value $envContent `
    -Encoding UTF8


Write-Host `
    "Server configuration created." `
    -ForegroundColor Green


# --------------------------------------------------
# DATABASE SCHEMA
# --------------------------------------------------

Write-Step "Creating database tables"


$schemaPath =
    Join-Path `
        $sourceDirectory `
        "schema.sql"


if (-not (Test-Path $schemaPath)) {
    throw `
        "schema.sql could not be found."
}


$previousPassword =
    $env:PGPASSWORD


try {

    $env:PGPASSWORD =
        $PostgresAdminPassword


    & $script:PsqlPath `
        -h localhost `
        -p $PostgresPort `
        -U postgres `
        -d sku_generator `
        -v ON_ERROR_STOP=1 `
        -f $schemaPath


    if ($LASTEXITCODE -ne 0) {
        throw `
            "Could not apply database schema."
    }
}
finally {

    $env:PGPASSWORD =
        $previousPassword
}


Write-Host `
    "Database schema ready." `
    -ForegroundColor Green


# --------------------------------------------------
# FIREWALL
# --------------------------------------------------

Write-Step "Configuring Windows Firewall"


$existingFirewallRule =
    Get-NetFirewallRule `
        -DisplayName "SKU Server API" `
        -ErrorAction SilentlyContinue


if (-not $existingFirewallRule) {

    New-NetFirewallRule `
        -DisplayName "SKU Server API" `
        -Direction Inbound `
        -Protocol TCP `
        -LocalPort 3000 `
        -Action Allow `
        -Profile Private,Domain |
    Out-Null


    Write-Host `
        "Firewall rule created." `
        -ForegroundColor Green
}
else {

    Write-Host `
        "Firewall rule already exists." `
        -ForegroundColor Yellow
}


# --------------------------------------------------
# WINDOWS SERVICE
# --------------------------------------------------

Write-Step "Installing SKU Server Windows Service"


$serviceName =
    "SkuServerService"


$serviceExecutable =
    Join-Path `
        $InstallDirectory `
        "SkuServerService.exe"


$existingService =
    Get-Service `
        -Name $serviceName `
        -ErrorAction SilentlyContinue


if ($existingService) {

    Write-Host `
        "Existing SKU Server service found." `
        -ForegroundColor Yellow


    if (
        $existingService.Status -ne
        "Stopped"
    ) {

        Stop-Service `
            -Name $serviceName `
            -Force


        Start-Sleep -Seconds 2
    }


    sc.exe delete $serviceName |
        Out-Null


    for (
        $attempt = 1;
        $attempt -le 10;
        $attempt++
    ) {

        $remainingService =
            Get-Service `
                -Name $serviceName `
                -ErrorAction SilentlyContinue


        if (-not $remainingService) {
            break
        }


        Start-Sleep -Seconds 1
    }
}


New-Service `
    -Name $serviceName `
    -BinaryPathName "`"$serviceExecutable`"" `
    -DisplayName "SKU Server" `
    -Description "CompuClear SKU Generator backend server" `
    -StartupType Automatic |
Out-Null


& sc.exe `
    failure `
    $serviceName `
    "reset=" `
    "86400" `
    "actions=" `
    "restart/5000/restart/5000/restart/5000" |
Out-Null


Start-Service `
    -Name $serviceName


Start-Sleep -Seconds 3


$service =
    Get-Service `
        -Name $serviceName


if (
    $service.Status -ne
    "Running"
) {

    throw `
        "SKU Server Windows Service failed to start."
}


Write-Host `
    "SKU Server service is running." `
    -ForegroundColor Green


# --------------------------------------------------
# API HEALTH CHECK
# --------------------------------------------------

Write-Step "Testing SKU Server"


$apiReady =
    $false


$healthCheckDeadline =
    (Get-Date).AddMinutes(3)


$attempt =
    0


while (
    (Get-Date) -lt
    $healthCheckDeadline
) {

    $attempt++


    try {

        $response =
            Invoke-RestMethod `
                -Uri "http://localhost:3000/api/database-test" `
                -Method Get `
                -TimeoutSec 3


        if (
            $response.message -eq
            "Database connected successfully"
        ) {

            $apiReady =
                $true

            break
        }
    }
    catch {
    }


    Write-Host `
        "Waiting for SKU Server to become ready (attempt $attempt)..." `
        -ForegroundColor Yellow


    Start-Sleep -Seconds 2
}


if (-not $apiReady) {

    throw `
        "SKU Server started, but the API did not become ready within 3 minutes."
}


Write-Host `
    "SKU Server API is working." `
    -ForegroundColor Green


# --------------------------------------------------
# SERVER ADDRESS
# --------------------------------------------------

Write-Step "Detecting server address"


$lanIp =
    Get-LanIpAddress


$serverAddressFile =
    Join-Path `
        $InstallDirectory `
        "server-address.txt"


if ($lanIp) {

    Set-Content `
        -Path $serverAddressFile `
        -Value "http://${lanIp}:3000" `
        -Encoding UTF8
}
else {

    Set-Content `
        -Path $serverAddressFile `
        -Value "The server IP could not be detected automatically. Run ipconfig and use the IPv4 address with port 3000." `
        -Encoding UTF8
}


if (-not (Test-Path $serverAddressFile)) {

    throw `
        "Could not create server-address.txt."
}


Write-Host `
    "Server address file created." `
    -ForegroundColor Green


# --------------------------------------------------
# COMPLETE
# --------------------------------------------------

Write-Step "SKU Server installation complete"


Write-Host `
    "PostgreSQL:      Ready" `
    -ForegroundColor Green


Write-Host `
    "Database:        Ready" `
    -ForegroundColor Green


Write-Host `
    "Windows Service: Running" `
    -ForegroundColor Green


Write-Host `
    "API:             Ready" `
    -ForegroundColor Green


Write-Host ""


if ($lanIp) {

    Write-Host `
        "Server address:" `
        -ForegroundColor White


    Write-Host ""


    Write-Host `
        "http://${lanIp}:3000" `
        -ForegroundColor Cyan


    Write-Host ""


    Write-Host `
        "Use this address in SKU Generator on client computers."
}
else {

    Write-Host `
        "Could not automatically determine the LAN IP address." `
        -ForegroundColor Yellow


    Write-Host `
        "Run ipconfig and use the server's IPv4 address with port 3000."
}


Write-Host ""


Write-Host `
    "Installation completed successfully." `
    -ForegroundColor Green


exit 0