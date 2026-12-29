#!/usr/bin/env python3
"""Publica en Instagram y Facebook lo que toca hoy (hora de La Paz, BCS).

Estructura:
  redes/publicaciones/AAAA-MM-DD[_solo-IG|_solo-FB]/<n>-<nombre>/01.jpg, 02.jpg..., copy.txt
  - Cada subcarpeta es un post. Se publican en orden (1, 2, 3 = derecha, centro, izquierda).
  - Una imagen = post simple; varias = carrusel (IG) / álbum (FB).
  - Reel: subcarpeta con reel.mp4 + copy.txt (y opcional portada.jpg). En IG va solo a la
    pestaña Reels (share_to_feed=false, no toca la cuadrícula); en FB como reel de la página.
  - redes/publicado.json guarda lo ya publicado para nunca repetir.

Variables de entorno:
  META_PAGE_TOKEN  token de la página (obligatorio salvo en --dry-run)
  FB_PAGE_ID       id de la página de Facebook
  IG_USER_ID       opcional; si falta se obtiene de la página
  IMAGE_BASE_URL   URL pública donde viven las imágenes (raíz del repo)
  VIDEO_BASE_URL   URL pública para los videos (por defecto el sitio, que los sirve como video/mp4)
"""
import argparse, json, os, re, sys, time, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone

GRAPH = "https://graph.facebook.com/" + os.environ.get("GRAPH_VERSION", "v27.0")
LA_PAZ = timezone(timedelta(hours=-7))  # BCS: UTC-7 todo el año
HERE = os.path.dirname(os.path.abspath(__file__))
PUBS = os.path.join(HERE, "publicaciones")
STATE = os.path.join(HERE, "publicado.json")
HOUR = int(os.environ.get("PUBLISH_HOUR", "13"))


def api(method, path, **params):
    params["access_token"] = os.environ["META_PAGE_TOKEN"]
    data = urllib.parse.urlencode(params).encode()
    url = f"{GRAPH}/{path}"
    if method == "GET":
        req = urllib.request.Request(url + "?" + data.decode())
    else:
        req = urllib.request.Request(url, data=data, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode(errors="replace")
        raise RuntimeError(f"{method} {path}: {e.code} {body}") from None


def wait_ready(container_id, tries=30):
    for _ in range(tries):
        st = api("GET", container_id, fields="status_code,status").get("status_code")
        if st == "FINISHED":
            return
        if st in ("ERROR", "EXPIRED"):
            raise RuntimeError(f"contenedor {container_id}: {st}")
        time.sleep(5)
    raise RuntimeError(f"contenedor {container_id} no quedó listo")


class MaybePublished(Exception):
    """IG respondió con error pero el post pudo haber salido: se registra para no repetirlo."""
    def __init__(self, ref, msg):
        super().__init__(msg)
        self.ref = ref


def ig_live(ig_id, caption):
    """Id del post de IG reciente con el mismo copy, o None."""
    head = caption.strip()[:80]
    for m in api("GET", f"{ig_id}/media", fields="id,caption", limit="25").get("data", []):
        if (m.get("caption") or "").strip()[:80] == head:
            return m["id"]
    return None


def ig_publish(ig_id, c, caption):
    try:
        return api("POST", f"{ig_id}/media_publish", creation_id=c)["id"]
    except RuntimeError as e:
        # IG a veces publica y aun así responde con error (p. ej. 2207051 "Se bloqueó la acción").
        time.sleep(20)
        try:
            live = ig_live(ig_id, caption)
        except RuntimeError:
            live = None
        if live:
            print("   IG respondió con error pero el post sí salió")
            return live
        raise MaybePublished(f"revisar-en-IG:{c}", f"{e} (no se reintenta: revisa en IG si salió)")


def publish_ig(ig_id, urls, caption):
    if len(urls) == 1:
        c = api("POST", f"{ig_id}/media", image_url=urls[0], caption=caption)["id"]
    else:
        kids = []
        for u in urls:
            k = api("POST", f"{ig_id}/media", image_url=u, is_carousel_item="true")["id"]
            wait_ready(k)
            kids.append(k)
        c = api("POST", f"{ig_id}/media", media_type="CAROUSEL",
                children=",".join(kids), caption=caption)["id"]
    wait_ready(c)
    return ig_publish(ig_id, c, caption)


def publish_ig_reel(ig_id, video_url, caption, cover_url=None):
    params = dict(media_type="REELS", video_url=video_url, caption=caption, share_to_feed="false")
    if cover_url:
        params["cover_url"] = cover_url
    c = api("POST", f"{ig_id}/media", **params)["id"]
    wait_ready(c, tries=120)  # hasta 10 min mientras IG procesa el video
    return ig_publish(ig_id, c, caption)


def publish_fb_reel(page_id, video_url, caption):
    vid = api("POST", f"{page_id}/video_reels", upload_phase="start")["video_id"]
    req = urllib.request.Request(
        f"https://rupload.facebook.com/video-upload/{GRAPH.rsplit('/', 1)[1]}/{vid}", method="POST",
        headers={"Authorization": "OAuth " + os.environ["META_PAGE_TOKEN"], "file_url": video_url})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            json.load(r)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"subida del reel {vid}: {e.code} {e.read().decode(errors='replace')}") from None
    api("POST", f"{page_id}/video_reels", upload_phase="finish", video_id=vid,
        video_state="PUBLISHED", description=caption)
    return vid


def publish_fb(page_id, urls, caption):
    if len(urls) == 1:
        r = api("POST", f"{page_id}/photos", url=urls[0], message=caption)
        return r.get("post_id") or r["id"]
    ids = [api("POST", f"{page_id}/photos", url=u, published="false")["id"] for u in urls]
    params = {f"attached_media[{i}]": json.dumps({"media_fbid": x}) for i, x in enumerate(ids)}
    return api("POST", f"{page_id}/feed", message=caption, **params)["id"]


def day_folders(day):
    out = []
    # los reels (carpetas AAAA-MM-DD_reel) van después de los posts del día
    for name in sorted(os.listdir(PUBS), key=lambda n: ("_reel" in n, n)):
        if name[:10] != day:
            continue
        nets = ["ig", "fb"]
        if name.endswith("_solo-IG"):
            nets = ["ig"]
        elif name.endswith("_solo-FB"):
            nets = ["fb"]
        m = re.match(r"\d{4}-\d{2}-\d{2}_(\d{2})(\d{2})(?:_|$)", name)  # hora opcional: AAAA-MM-DD_HHMM_...
        hm = (int(m.group(1)), int(m.group(2))) if m else (HOUR, 0)
        out.append((name, nets, hm))
    return sorted(out, key=lambda x: x[2])  # estable: dentro de la misma hora respeta el orden de arriba


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fecha", help="AAAA-MM-DD (por defecto, hoy en La Paz)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-esperar", action="store_true", help="no esperar la hora de publicación")
    a = ap.parse_args()

    now = datetime.now(LA_PAZ)
    day = a.fecha or now.strftime("%Y-%m-%d")
    scheduled = not a.fecha and not a.no_esperar and not a.dry_run

    state = json.load(open(STATE)) if os.path.exists(STATE) else {}
    base = os.environ.get("IMAGE_BASE_URL", "").rstrip("/")
    vbase = os.environ.get("VIDEO_BASE_URL", "https://damianadigital.com").rstrip("/")
    page_id = os.environ.get("FB_PAGE_ID", "")
    ig_id = os.environ.get("IG_USER_ID", "")
    if a.dry_run and os.environ.get("META_PAGE_TOKEN"):
        pg = api("GET", page_id, fields="name,instagram_business_account{id,username}")
        print(f"Token OK: página {pg.get('name')}, IG @{pg.get('instagram_business_account', {}).get('username')}")
        igid = pg.get("instagram_business_account", {}).get("id")
        if igid:
            print("Últimos posts en IG:")
            for m in api("GET", f"{igid}/media", fields="id,timestamp,caption", limit="15").get("data", []):
                print(f"   {m['timestamp']} {m['id']} {(m.get('caption') or '')[:50]!r}")
    folders = day_folders(day)
    if not folders:
        print(f"{day}: no hay nada programado")
        return 0
    if not a.dry_run and not ig_id:
        ig_id = api("GET", page_id, fields="instagram_business_account")["instagram_business_account"]["id"]

    errors, first, broken = [], True, set()
    for folder, nets, (hh, mm) in folders:
        if scheduled:
            wait = (datetime.now(LA_PAZ).replace(hour=hh, minute=mm, second=0, microsecond=0) - datetime.now(LA_PAZ)).total_seconds()
            if wait > 3600:
                print(f"{folder}: toca a las {hh}:{mm:02d}, lo publica una corrida posterior")
                continue
            if wait > 0:
                print(f"Esperando {int(wait)} s hasta las {hh}:{mm:02d} de La Paz")
                time.sleep(wait)
        for post in sorted(os.listdir(os.path.join(PUBS, folder))):
            pdir = os.path.join(PUBS, folder, post)
            if not os.path.isdir(pdir):
                continue
            imgs = sorted(f for f in os.listdir(pdir) if f.lower().endswith((".jpg", ".jpeg")))
            caption = open(os.path.join(pdir, "copy.txt"), encoding="utf-8").read().strip()
            rel = f"redes/publicaciones/{urllib.parse.quote(folder)}/{urllib.parse.quote(post)}"
            is_reel = os.path.exists(os.path.join(pdir, "reel.mp4"))
            if is_reel:
                video = f"{vbase}/{rel}/reel.mp4"
                cover = f"{base}/{rel}/portada.jpg" if "portada.jpg" in imgs else None
                urls = [video]
            else:
                urls = [f"{base}/{rel}/{f}" for f in imgs]
            for net in nets:
                key = f"{folder}/{post}/{net}"
                if key in state:
                    print(f"ya publicado: {key}")
                    continue
                if net in broken and not is_reel:
                    print(f"saltado (falló uno antes y se rompería el orden): {key}")
                    errors.append(f"{key}: saltado")
                    continue
                what = "reel" if is_reel else f"{len(urls)} imagen(es)"
                print(f"{'[prueba] ' if a.dry_run else ''}{net.upper()} {folder}/{post}: {what}")
                if a.dry_run:
                    for u in urls:
                        print("   ", u)
                    continue
                if not first:
                    time.sleep(45)  # deja tiempo entre posts para que el orden del grid se respete
                first = False
                if net == "ig":
                    try:
                        live = ig_live(ig_id, caption)
                    except RuntimeError as e:
                        live = None
                        print("   no pude revisar IG:", e)
                    if live:
                        print(f"   ya está en IG ({live}), solo lo registro")
                        state[key] = {"id": live, "at": datetime.now(LA_PAZ).isoformat(timespec="seconds")}
                        json.dump(state, open(STATE, "w"), indent=1, ensure_ascii=False)
                        continue
                try:
                    if is_reel:
                        pid = (publish_ig_reel(ig_id, video, caption, cover) if net == "ig"
                               else publish_fb_reel(page_id, video, caption))
                    else:
                        pid = publish_ig(ig_id, urls, caption) if net == "ig" else publish_fb(page_id, urls, caption)
                    state[key] = {"id": pid, "at": datetime.now(LA_PAZ).isoformat(timespec="seconds")}
                    json.dump(state, open(STATE, "w"), indent=1, ensure_ascii=False)
                    print("   publicado:", pid)
                except MaybePublished as e:
                    # se registra para que ninguna corrida lo vuelva a intentar y se duplique
                    state[key] = {"id": e.ref, "at": datetime.now(LA_PAZ).isoformat(timespec="seconds")}
                    json.dump(state, open(STATE, "w"), indent=1, ensure_ascii=False)
                    print("   ERROR:", e)
                    errors.append(f"{key}: {e}")
                    if not is_reel:
                        broken.add(net)
                except Exception as e:
                    print("   ERROR:", e)
                    errors.append(f"{key}: {e}")
                    if not is_reel:  # un reel fallido no desordena la cuadrícula
                        broken.add(net)
    if errors:
        print("\nFallaron:\n" + "\n".join(errors))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
