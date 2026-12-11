using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

static class Launcher
{
    [STAThread]
    static void Main()
    {
        string desktop = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, @"App\desktop");
        try
        {
            Process.Start(new ProcessStartInfo {
                FileName = Path.Combine(desktop, @"runtime\electron.exe"),
                Arguments = "\"" + desktop + "\"",
                WorkingDirectory = desktop,
                UseShellExecute = false
            });
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, "AI Prompt Library");
        }
    }
}
