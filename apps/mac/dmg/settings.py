# The dmg the release workflow publishes (D379, .github/workflows/mac-release.yml), for dmgbuild 1.6.7:
#   dmgbuild -s apps/mac/dmg/settings.py -D app="<dir>/Quina Musical.app" "Quina Musical" QuinaMusical.dmg
# One window: the app on the left, an arrow, and a link to Applications to drag it onto. The background is plain with
# the arrow (background.svg; background.png and @2x are its renders: rsvg-convert -w 640 / -w 1280). The disk's own
# icon is the app's icon (Info.plist CFBundleIconFile, in Contents/Resources).
import inspect
import os
import plistlib

here = os.path.dirname(os.path.abspath(inspect.currentframe().f_code.co_filename))
app = os.path.abspath(defines["app"])  # noqa: F821 (dmgbuild's -D)
app_name = os.path.basename(app)

with open(os.path.join(app, "Contents", "Info.plist"), "rb") as f:
    info = plistlib.load(f)
icon_file = info.get("CFBundleIconFile")
if icon_file:
    icon = os.path.join(app, "Contents", "Resources", icon_file if icon_file.endswith(".icns") else icon_file + ".icns")

format = "ULFO"
filesystem = "HFS+"
files = [app]
symlinks = {"Applications": "/Applications"}

background = os.path.join(here, "background.png")
window_rect = ((200, 160), (640, 400))
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
show_icon_preview = False
icon_size = 128
text_size = 13
icon_locations = {app_name: (180, 190), "Applications": (460, 190)}
