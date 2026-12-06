using SourceTrace;

foreach (string line in File.ReadLines(args.Single()))
{
    string[] test = line.Split('\t');
    bool allowed = Uri.TryCreate(test[1], UriKind.Absolute, out var uri) && ProviderRoutes.Allowed(uri);
    if (allowed != (test[0] == "allow")) throw new Exception("Unexpected route decision for " + test[1]);
}
Console.WriteLine("Verified Windows provider routes.");
