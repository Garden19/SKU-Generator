using System.Diagnostics;

namespace SkuServerService;

public class Worker : BackgroundService
{
    private readonly ILogger<Worker> _logger;

    private Process? _nodeProcess;

    public Worker(
        ILogger<Worker> logger
    )
    {
        _logger = logger;
    }

    protected override async Task ExecuteAsync(
        CancellationToken stoppingToken
    )
    {
        _logger.LogInformation(
            "SKU Server Service started."
        );

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunBackendAsync(
                    stoppingToken
                );
            }
            catch (OperationCanceledException)
                when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(
                    ex,
                    "The SKU backend stopped unexpectedly."
                );
            }

            if (!stoppingToken.IsCancellationRequested)
            {
                _logger.LogWarning(
                    "Restarting SKU backend in 5 seconds."
                );

                await Task.Delay(
                    TimeSpan.FromSeconds(5),
                    stoppingToken
                );
            }
        }

        StopNodeProcess();

        _logger.LogInformation(
            "SKU Server Service stopped."
        );
    }

    private async Task RunBackendAsync(
        CancellationToken stoppingToken
    )
    {
        var backendPath =
            GetBackendPath();

        var nodePath =
            Path.Combine(
                backendPath,
                "runtime",
                "node.exe"
            );

        var serverPath =
            Path.Combine(
                backendPath,
                "server.js"
            );

        if (!Directory.Exists(backendPath))
        {
            throw new DirectoryNotFoundException(
                $"Backend folder not found: {backendPath}"
            );
        }

        if (!File.Exists(nodePath))
        {
            throw new FileNotFoundException(
                "Bundled Node runtime was not found.",
                nodePath
            );
        }

        if (!File.Exists(serverPath))
        {
            throw new FileNotFoundException(
                "server.js was not found.",
                serverPath
            );
        }

        _logger.LogInformation(
            "Starting SKU backend from {BackendPath}",
            backendPath
        );

        var startInfo =
            new ProcessStartInfo
            {
                FileName = nodePath,
                Arguments = "\"server.js\"",
                WorkingDirectory = backendPath,

                UseShellExecute = false,
                CreateNoWindow = true,

                RedirectStandardOutput = true,
                RedirectStandardError = true
            };

        _nodeProcess =
            new Process
            {
                StartInfo = startInfo,
                EnableRaisingEvents = true
            };

        _nodeProcess.OutputDataReceived +=
            (_, args) =>
            {
                if (
                    !string.IsNullOrWhiteSpace(
                        args.Data
                    )
                )
                {
                    _logger.LogInformation(
                        "Node: {Message}",
                        args.Data
                    );
                }
            };

        _nodeProcess.ErrorDataReceived +=
            (_, args) =>
            {
                if (
                    !string.IsNullOrWhiteSpace(
                        args.Data
                    )
                )
                {
                    _logger.LogError(
                        "Node: {Message}",
                        args.Data
                    );
                }
            };

        if (!_nodeProcess.Start())
        {
            throw new InvalidOperationException(
                "Could not start the SKU backend."
            );
        }

        _nodeProcess.BeginOutputReadLine();
        _nodeProcess.BeginErrorReadLine();

        _logger.LogInformation(
            "SKU backend started with process ID {ProcessId}.",
            _nodeProcess.Id
        );

        try
        {
            await _nodeProcess.WaitForExitAsync(
                stoppingToken
            );

            _logger.LogWarning(
                "SKU backend exited with code {ExitCode}.",
                _nodeProcess.ExitCode
            );
        }
        finally
        {
            StopNodeProcess();
        }
    }

    private string GetBackendPath()
    {
        var configuredPath =
            Environment.GetEnvironmentVariable(
                "SKU_SERVER_BACKEND_PATH"
            );

        if (
            !string.IsNullOrWhiteSpace(
                configuredPath
            )
        )
        {
            return Path.GetFullPath(
                configuredPath
            );
        }

        return Path.Combine(
            AppContext.BaseDirectory,
            "Backend"
        );
    }

    private void StopNodeProcess()
    {
        if (_nodeProcess is null)
        {
            return;
        }

        try
        {
            if (!_nodeProcess.HasExited)
            {
                _logger.LogInformation(
                    "Stopping SKU backend."
                );

                _nodeProcess.Kill(
                    entireProcessTree: true
                );

                _nodeProcess.WaitForExit(
                    5000
                );
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "There was a problem stopping the SKU backend."
            );
        }
        finally
        {
            _nodeProcess.Dispose();
            _nodeProcess = null;
        }
    }

    public override Task StopAsync(
        CancellationToken cancellationToken
    )
    {
        StopNodeProcess();

        return base.StopAsync(
            cancellationToken
        );
    }
}