# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
"""GTK desktop host for the shared offline library."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from threading import Timer

import gi
gi.require_version("Gtk", "4.0")
gi.require_version("WebKit", "6.0")
gi.require_version("Soup", "3.0")
from gi.repository import Gio, GLib, Gtk, Pango, Soup, WebKit

HERE = Path(__file__).resolve().parent
TITLE = "JAM Prompt Library"
APP_ID = "io.github.JramJAM.PromptLibrary"
HOME = "library://offline/"
LIMIT = 64 * 1024 * 1024 + 1024


def location(variable, fallback):
    override = os.getenv("PROMPT_LIBRARY_DATA")
    if override:
        return Path(override).resolve()
    base = Path(os.getenv(variable, ""))
    return (base if base.is_absolute() else Path.home() / fallback) / "jam-ai-prompt-library"


def save_file(path, contents, *, replace=False):
    # Publish complete exports only, never overwrite an existing backup or link.
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        pending = Path(stream.name)
        try:
            stream.write(contents)
            stream.flush()
            os.fsync(stream.fileno())
            if replace:
                pending.replace(path)
            else:
                os.link(pending, path)
        finally:
            pending.unlink(missing_ok=True)


def theme_exports(payload):
    data = json.loads(payload)
    if not isinstance(data, dict):
        raise ValueError
    items = data.get("files", [data])
    if not isinstance(items, list) or not items:
        raise ValueError
    names, exports = set(), []
    size = 0
    for item in items:
        name, text = item["file"], item["text"]
        if (not isinstance(name, str) or not isinstance(text, str)
                or Path(name).name != name or not name.endswith(".json")
                or not name[:-5].strip() or len(name.encode()) > 255
                or any(c < " " or c in '<>:"\\|?*' for c in name)
                or re.match(r"^(con|prn|aux|nul|conin\$|conout\$|com[\d¹²³]|lpt[\d¹²³]) *\.", name, re.I)
                or name.casefold() in names):
            raise ValueError
        size += len(text.encode())
        if size > LIMIT:
            raise ValueError
        names.add(name.casefold())
        exports.append((name, text))
    return exports


def save_themes(folder, exports):
    # Check the entire selection, including dangling links, before staging any
    # files. The final hard links also refuse to replace a concurrent creation.
    for name, _ in exports:
        if os.path.lexists(folder / name):
            raise FileExistsError(name)
    with tempfile.TemporaryDirectory(dir=folder) as staging:
        for name, text in exports:
            save_file(Path(staging) / name, text.encode())
        for name, _ in exports:
            os.link(Path(staging) / name, folder / name)


def read_bounds(path):
    try:
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 1024:
            return None
        width, height, maximized = json.loads(path.read_text(encoding="utf-8"))
        if (type(width) is int and type(height) is int and isinstance(maximized, bool)
                and 0 < width <= 100000 and 0 < height <= 100000):
            return width, height, maximized
    except (OSError, ValueError, TypeError):
        pass
    return None


class Bridge:
    def __init__(self, node):
        self.process = subprocess.Popen([node, HERE / "bridge.mjs"], stdin=subprocess.PIPE,
                                        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        self.worker = ThreadPoolExecutor(max_workers=1)

    def exchange(self, method, uri, stream):
        data = bytearray()
        while stream:
            chunk = stream.read_bytes(65536, None).get_data()
            if not chunk:
                break
            data.extend(chunk)
            if len(data) > LIMIT:
                return 413, "application/json", b'{"error":"This request exceeds 64 MB."}'
        if b"\n" in data or b"\r" in data:
            return 400, "application/json", b'{"error":"Invalid request."}'
        # A stalled helper must not hang the window or block shutdown forever.
        # A failed write might have reached storage, so never retry it here.
        watchdog = Timer(65, self.process.kill)
        watchdog.start()
        try:
            return self.send(method, uri, data)
        finally:
            watchdog.cancel()

    def send(self, method, uri, data):
        # The renderer sends JSON.stringify without literal line breaks.
        self.process.stdin.write(json.dumps([method, uri]).encode() + b"\t" + data + b"\n")
        self.process.stdin.flush()
        status, mime, size = json.loads(self.process.stdout.readline(256))
        content = self.process.stdout.read(size)
        if len(content) != size:
            raise EOFError
        return status, mime, content

    def close(self):
        self.worker.shutdown(wait=True)
        try:
            self.process.stdin.close()
        except BrokenPipeError:
            pass
        self.process.stdout.close()
        try:
            self.process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()


class Library(Gtk.Application):
    def __init__(self, node):
        self.data = location("XDG_DATA_HOME", ".local/share")
        identity = APP_ID
        if os.getenv("PROMPT_LIBRARY_DATA"):
            identity += ".test" + hashlib.sha256(os.fsencode(self.data)).hexdigest()[:16]
        super().__init__(application_id=identity)
        self.node = node
        self.bridge = None
        self.shutting_down = False
        self.window = None
        self.sidebar = None
        self.state = location("XDG_STATE_HOME", ".local/state") / "window.json"
        self.profile = self.data / "desktop-profile"
        self.cache = location("XDG_CACHE_HOME", ".cache") / "webkit"

    def alert(self, message):
        Gtk.AlertDialog(message=TITLE, detail=message).show(self.window)

    def do_activate(self):
        if self.window:
            self.window.present()
            return
        quit_action = Gio.SimpleAction.new("quit", None)
        quit_action.connect("activate", lambda *_: self.window.close())
        self.add_action(quit_action)
        self.set_accels_for_action("app.quit", ["<Control>q"])
        self.window = Gtk.ApplicationWindow(application=self, title=TITLE + " — Offline")
        Gtk.IconTheme.get_for_display(self.window.get_display()).add_search_path(str(HERE))
        self.window.set_icon_name(APP_ID)
        bounds = read_bounds(self.state)
        self.keep_state = not bounds and os.path.lexists(self.state)
        width, height, maximized = bounds or (1300, 840, False)
        monitor = self.window.get_display().get_monitors().get_item(0)
        if monitor:
            area = monitor.get_geometry()
            width, height = min(width, area.width), min(height, area.height)
        self.window.set_default_size(max(320, width), max(300, height))
        if maximized:
            self.window.maximize()
        try:
            for directory in (self.profile, self.cache, self.state.parent):
                directory.mkdir(parents=True, exist_ok=True, mode=0o700)
            self.bridge = Bridge(self.node)
        except OSError:
            self.window.present()
            self.alert("Check Node.js and write access to the library, cache and state folders. Then reopen the app.")
            return
        context = WebKit.WebContext.new()
        security = context.get_security_manager()
        security.register_uri_scheme_as_secure("library")
        security.register_uri_scheme_as_cors_enabled("library")
        context.register_uri_scheme("library", self.request)
        session = WebKit.NetworkSession.new(str(self.profile), str(self.cache))
        self.view = WebKit.WebView(web_context=context, network_session=session)
        self.view.connect("decide-policy", self.policy)
        self.view.connect("create", self.create_sidebar)
        self.view.connect("web-process-terminated", self.crashed)
        self.view.connect("close", self.closed)
        self.window.connect("close-request", self.closing)
        self.window.set_child(self.view)
        self.setup_appearance()
        manager = self.view.get_user_content_manager()
        manager.register_script_message_handler_with_reply("chooseLibrary")
        manager.connect("script-message-with-reply-received::chooseLibrary", self.choose_library)
        manager.register_script_message_handler_with_reply("saveExport")
        manager.connect("script-message-with-reply-received::saveExport", self.export)
        manager.register_script_message_handler_with_reply("saveThemes")
        manager.connect("script-message-with-reply-received::saveThemes", self.export, True)
        self.view.load_uri(HOME)
        self.window.present()
        if self.keep_state:
            self.alert("The saved window size could not be read. The original window.json has been kept. Move it aside to save new sizes.")

    def policy(self, view, decision, kind):
        if kind == WebKit.PolicyDecisionType.RESPONSE:
            return False
        if (view != self.view or kind == WebKit.PolicyDecisionType.NEW_WINDOW_ACTION or
                decision.get_navigation_action().get_request().get_uri() != HOME):
            decision.ignore()
            return True
        return False

    def create_sidebar(self, view, action):
        if (self.sidebar or view.get_uri() != HOME or not action.is_user_gesture()
                or action.get_request().get_uri() != ""):
            return None
        # A related view keeps the live library controls in the opener's process.
        popup = WebKit.WebView(related_view=view, settings=view.get_settings())
        popup.connect("decide-policy", self.policy)
        popup.connect("ready-to-show", self.show_sidebar)
        popup.connect("close", self.destroy_sidebar)
        self.sidebar = Gtk.ApplicationWindow(application=self, title=TITLE + " — Sidebar")
        self.sidebar.set_icon_name(APP_ID)
        self.sidebar.set_child(popup)
        self.sidebar.connect("close-request", self.close_sidebar)
        return popup

    def show_sidebar(self, popup):
        # WebKit can omit the target frame name in the create signal.
        def checked(view, result):
            if not self.sidebar or self.sidebar.get_child() != view:
                return
            try:
                valid = view.evaluate_javascript_finish(result).to_boolean()
            except GLib.Error:
                valid = False
            if not valid:
                self.close_sidebar(self.sidebar)
                return
            bounds = view.get_window_properties().get_geometry()
            self.sidebar.set_default_size(max(320, bounds.width), max(300, bounds.height))
            self.sidebar.present()

        popup.evaluate_javascript("window.name === 'jam-library-sidebar' && location.href === 'about:blank'",
                                  -1, None, None, None, checked)

    def close_sidebar(self, window):
        # Close the script-created window so the opener sees window.closed immediately.
        window.get_child().evaluate_javascript("window.close()", -1, None, None, None, None)
        return True

    def destroy_sidebar(self, view=None):
        if self.sidebar and (view is None or self.sidebar.get_child() == view):
            self.sidebar.destroy()
            self.sidebar = None

    def crashed(self, view, reason):
        self.destroy_sidebar()
        self.window.disconnect_by_func(self.closing)
        self.alert("The library window stopped responding. Close it and reopen the app. Check the last save and any recovered edits.")

    def request(self, request, *_):
        # Returning focus from a closing sidebar can queue a final refresh.
        if self.shutting_down:
            self.respond(request, 503, "application/json", b'{}')
            return
        method, uri = request.get_http_method(), request.get_uri()
        body = None
        if method == "POST":
            if request.get_http_headers().get_one("X-Prompt-Library") != "1":
                self.respond(request, 403, "application/json", b"{}")
                return
            body = request.get_http_body()
        future = self.bridge.worker.submit(self.bridge.exchange, method, uri, body)
        future.add_done_callback(lambda result: GLib.idle_add(self.ready, request, result))

    def ready(self, request, result):
        try:
            status, mime, data = result.result()
        except (OSError, ValueError, EOFError, GLib.Error):
            status, mime, data = 503, "application/json", b'{"error":"Reopen the app and check your last save."}'
        if request.get_uri() == HOME and status != 200:
            mime, data = "text/plain", b"Could not start the library. Check Node.js and the application files."
        self.respond(request, status, mime, data)

    @staticmethod
    def respond(request, status, mime, data):
        source = Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(data))
        response = WebKit.URISchemeResponse.new(source, len(data))
        response.set_status(status, None)
        headers = Soup.MessageHeaders.new(Soup.MessageHeadersType.RESPONSE)
        headers.append("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        headers.append("Cache-Control", "no-store")
        response.set_http_headers(headers)
        response.set_content_type(mime)
        request.finish_with_response(response)

    def setup_appearance(self):
        self.settings = self.window.get_settings()
        for key in ("gtk-theme-name", "gtk-enable-animations", "gtk-font-name", "gtk-xft-dpi", "gtk-application-prefer-dark-theme"):
            self.settings.connect("notify::" + key, self.appearance)
        self.preferences = {}
        schemas = Gio.SettingsSchemaSource.get_default()
        for name in ("org.gnome.desktop.interface", "org.gnome.desktop.a11y.interface"):
            schema = schemas and schemas.lookup(name, True)
            if schema:
                settings = Gio.Settings.new_full(schema, None, None)
                for key in ("color-scheme", "high-contrast"):
                    if schema.has_key(key):
                        self.preferences[key] = settings
                        settings.connect("changed::" + key, self.appearance)
        self.view.connect("load-changed", self.loaded)

    def loaded(self, view, event):
        if event == WebKit.LoadEvent.FINISHED:
            self.appearance()

    def appearance(self, *_):
        def preference(key, default):
            return self.preferences[key].get_value(key).unpack() if key in self.preferences else default
        theme = self.settings.props.gtk_theme_name.lower()
        scheme = preference("color-scheme", "default")
        dark = scheme == "prefer-dark" or (scheme == "default" and
                ("dark" in theme or self.settings.props.gtk_application_prefer_dark_theme))
        contrast = preference("high-contrast", False) or "highcontrast" in theme
        font = Pango.FontDescription.from_string(self.settings.props.gtk_font_name)
        self.view.get_settings().set_sans_serif_font_family(font.get_family() or "sans-serif")
        # WebKitGTK already applies the desktop DPI and text scaling. Extra zoom would apply it twice.
        style = self.window.get_style_context()
        accent = ""
        for key in ("accent_bg_color", "theme_selected_bg_color"):
            found, color = style.lookup_color(key)
            if found:
                accent = color.to_string()
                break
        info = dict(dark=dark, contrast=contrast, accent=accent, font=font.get_family(),
                    animate=self.settings.props.gtk_enable_animations)
        self.view.evaluate_javascript("window.dispatchEvent(new CustomEvent('desktop-style', {detail:" +
                                      json.dumps(info) + "}))", -1, None, None, None, None)

    def choose_library(self, manager, value, reply):
        if self.view.get_uri() != HOME or not value.is_string() or value.to_string() not in ("create", "connect"):
            reply.return_error_message("Invalid request")
            return True
        create = value.to_string() == "create"
        dialog = Gtk.FileDialog(title="Choose a new shared file" if create else "Connect to a shared library")
        if create:
            dialog.set_initial_name("Library.json")

        def chosen(dialog, task):
            try:
                finish = dialog.save_finish if create else dialog.open_finish
                path = finish(task).get_path()
            except GLib.Error as error:
                path = "" if error.matches(Gtk.DialogError.quark(), Gtk.DialogError.DISMISSED) else None
            if path is None:
                reply.return_error_message("Choose a local or mounted folder")
            else:
                reply.return_value(value.new_string(value.get_context(), path))

        choose = dialog.save if create else dialog.open
        choose(self.window, None, chosen)
        return True

    def export(self, manager, value, reply, themes=False):
        if self.view.get_uri() != HOME or not value.is_string():
            reply.return_error_message("Invalid export")
            return True
        contents = value.to_string()
        name = f"{TITLE} {date.today()}.json"
        multiple = False
        if themes:
            try:
                exports = theme_exports(contents)
                multiple = len(exports) > 1
                name, contents = exports[0]
            except (ValueError, KeyError, TypeError):
                reply.return_error_message("Invalid theme export")
                return True
        if multiple:
            dialog = Gtk.FileDialog(title=f"Export {len(exports)} theme files to a folder")
        else:
            title = "Export themes to a new file" if themes else "Export library to a new file"
            dialog = Gtk.FileDialog(title=title, initial_name=name)

        def chosen(dialog, task):
            try:
                finish = dialog.select_folder_finish if multiple else dialog.save_finish
                destination = finish(task).get_path()
            except GLib.Error as error:
                if error.matches(Gtk.DialogError.quark(), Gtk.DialogError.DISMISSED):
                    reply.return_value(value.new_boolean(value.get_context(), False))
                else:
                    reply.return_error_message("Cannot open the save dialog")
                return
            if not destination:
                reply.return_error_message("Choose a local folder")
                return

            def done(result):
                if result.exception():
                    reply.return_error_message("Cannot create export")
                else:
                    reply.return_value(value.new_boolean(value.get_context(), True))

            if multiple:
                future = self.bridge.worker.submit(save_themes, Path(destination), exports)
            else:
                future = self.bridge.worker.submit(save_file, Path(destination), contents.encode())
            future.add_done_callback(lambda result: GLib.idle_add(done, result))

        choose = dialog.select_folder if multiple else dialog.save
        choose(self.window, None, chosen)
        return True

    def closing(self, window):
        self.view.try_close()
        return True

    def closed(self, view):
        if not self.keep_state:
            bounds = [*self.window.get_default_size(), self.window.is_maximized()]
            try:
                save_file(self.state, json.dumps(bounds).encode(), replace=True)
            except OSError:
                self.alert("Could not save the window size. Check state folder permissions.")
                self.keep_state = True
                return
        self.destroy_sidebar()
        self.window.destroy()

    def do_shutdown(self):
        self.shutting_down = True
        if self.bridge:
            self.bridge.close()
        Gtk.Application.do_shutdown(self)


if __name__ == "__main__":
    os.umask(0o077)
    GLib.set_application_name(TITLE)
    GLib.set_prgname(APP_ID)
    sys.exit(Library(sys.argv[1]).run([]))
