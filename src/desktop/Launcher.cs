// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyCopyright("Copyright (C) 2026 JramJAM")]
[assembly: AssemblyTitle("JAM AI Prompt Library")]
[assembly: AssemblyProduct("JAM AI Prompt Library")]
[assembly: AssemblyDescription("Open the offline prompt library")]

static class Launcher
{
    [STAThread]
    static int Main()
    {
        Application.EnableVisualStyles();
        try
        {
            string app = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app");
            string desktop = Path.Combine(app, "desktop");
            string runtime = Path.Combine(desktop, @"runtime\electron.exe");
            string[] required = {
                "assets.mjs", "server-control.mjs", "server.mjs", "http-server.mjs", "store.mjs", "storage-worker.mjs", "library.mjs",
                @"desktop\main.mjs", @"desktop\package.json", @"desktop\window-state.mjs",
                @"desktop\appearance.cjs", @"desktop\runtime\electron.exe"
            };
            foreach (string file in required)
                if (!File.Exists(Path.Combine(app, file))) throw new FileNotFoundException();
            using (Process child = Process.Start(new ProcessStartInfo {
                FileName = runtime,
                Arguments = "\"" + desktop + "\"",
                WorkingDirectory = desktop,
                UseShellExecute = false
            }))
            {
                if (child == null) throw new InvalidOperationException();
            }
            return 0;
        }
        catch (Exception)
        {
            MessageBox.Show("The desktop library could not start. Keep the launcher beside the app folder. " +
                "Check access to the folder and extract a fresh copy or repeat desktop setup. " +
                "Keep your original app\\data folder safe.", "JAM AI Prompt Library",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
