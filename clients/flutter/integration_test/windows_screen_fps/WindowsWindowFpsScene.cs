using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

public sealed class FpsScene : Form {
    private readonly Timer timer = new Timer();
    private readonly Stopwatch clock = Stopwatch.StartNew();
    private readonly string receipt;
    private long frames;
    private long priorFrames;
    private long priorMs;
    public FpsScene(string path) {
        receipt = path;
        Text = "BOOHTACORD FPS PROBE";
        ClientSize = new Size(1256, 1077);
        StartPosition = FormStartPosition.CenterScreen;
        DoubleBuffered = true;
        TopMost = true;
        timer.Interval = 8;
        timer.Tick += (sender, args) => Invalidate();
        Shown += (sender, args) => timer.Start();
        FormClosed += (sender, args) => timer.Stop();
    }
    protected override void OnPaint(PaintEventArgs e) {
        base.OnPaint(e);
        long now = clock.ElapsedMilliseconds;
        e.Graphics.Clear(Color.FromArgb(8,16,28));
        int pos = (int)((now * 0.55) % Math.Max(1, ClientSize.Width));
        for (int y=0; y<ClientSize.Height; y+=42) {
            var color = ((y / 42) % 2 == 0) ? Brushes.Cyan : Brushes.Orange;
            e.Graphics.FillRectangle(color, (pos + y * 3) % Math.Max(1, ClientSize.Width), y, 150, 22);
        }
        frames++;
        e.Graphics.DrawString("OWNED FPS SOURCE " + frames, Font, Brushes.White, 12, 12);
        if(now-priorMs>=1000) {
            double elapsed = (now-priorMs)/1000.0;
            File.AppendAllText(receipt, now + "," + (frames-priorFrames) + "," + elapsed.ToString(System.Globalization.CultureInfo.InvariantCulture) + Environment.NewLine);
            priorMs = now; priorFrames = frames;
        }
    }

    [STAThread]
    public static void Main(string[] args) {
        if(args.Length != 1) return;
        Application.EnableVisualStyles();
        Application.Run(new FpsScene(args[0]));
    }
}
