using SkuServerService;

var builder = Host.CreateApplicationBuilder(args);

builder.Services.AddWindowsService(options =>
{
    options.ServiceName = "SKU Server";
});

builder.Services.AddHostedService<Worker>();

var host = builder.Build();

host.Run();