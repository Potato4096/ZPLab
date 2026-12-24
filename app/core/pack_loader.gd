extends Node
## Web 按需资源包加载器（D-071）：当学科模块脚本不在主 PCK 中时，
## 拉取 packs_manifest.json，下载对应 .pck（sha256 校验 + user:// 本地缓存复用），
## 通过 ProjectSettings.load_resource_pack() 挂载到 res:// 下再加载脚本。
## 桌面版 / 编辑器内模块文件本地直接存在，不会触发任何网络下载。

const MANIFEST_FILE := "packs_manifest.json"
const CACHE_DIR := "user://packs"
const TIMEOUT_SEC := 60.0

var _manifest: Dictionary = {}
var _manifest_loading := false
var _inflight: Dictionary = {}


## 确保指定模块脚本可通过 ResourceLoader 访问（按需下载并挂载资源包）。
func ensure_script_available(module_id: String, script_path: String) -> bool:
	if ResourceLoader.exists(script_path):
		return true
	if _inflight.get(module_id, false):
		var waited := 0.0
		while _inflight.get(module_id, false) and waited < TIMEOUT_SEC + 10.0:
			await get_tree().create_timer(0.1).timeout
			if ResourceLoader.exists(script_path):
				return true
			waited += 0.1
		return ResourceLoader.exists(script_path)

	_inflight[module_id] = true
	var ok := await _download_and_mount(module_id, script_path)
	_inflight[module_id] = false
	return ok


func _download_and_mount(module_id: String, script_path: String) -> bool:
	if ResourceLoader.exists(script_path):
		return true
	var manifest_ok := await _ensure_manifest()
	if not manifest_ok:
		return false
	var packs: Dictionary = _manifest.get("packs", {})
	if not packs.has(module_id):
		return false
	var info: Dictionary = packs[module_id]
	var rel_file := str(info.get("file", ""))
	if rel_file == "":
		return false
	var sha256 := str(info.get("sha256", ""))
	var save_path := CACHE_DIR + "/" + rel_file.get_file()
	DirAccess.open("user://").make_dir_recursive("packs")

	# 本地缓存命中且哈希一致：直接挂载，无需重新下载（支持离线 / 二次访问秒开）
	if FileAccess.file_exists(save_path) and sha256 != "" and FileAccess.get_sha256(save_path) == sha256:
		print("[PackLoader] cache hit %s" % rel_file)
		return _mount_and_check(save_path, script_path)

	print("[PackLoader] fetching %s" % rel_file)
	var resp := await _http_get(rel_file)
	if not bool(resp.get("ok", false)):
		print("[PackLoader] download failed %s" % rel_file)
		return false
	var body: PackedByteArray = resp.get("body", PackedByteArray())
	if sha256 != "" and _bytes_sha256(body) != sha256:
		return false
	var f := FileAccess.open(save_path, FileAccess.WRITE)
	if f == null:
		return false
	f.store_buffer(body)
	f.close()
	return _mount_and_check(save_path, script_path)


func _mount_and_check(save_path: String, script_path: String) -> bool:
	if not ResourceLoader.exists(script_path):
		if not ProjectSettings.load_resource_pack(save_path, false):
			print("[PackLoader] load_resource_pack failed: %s" % save_path)
			return false
	if not ResourceLoader.exists(script_path):
		print("[PackLoader] script still missing after mount: %s" % script_path)
		return false
	var script := load(script_path)
	var ok := script != null and script is Script and (script as Script).can_instantiate()
	print("[PackLoader] mounted %s script_ok=%s" % [save_path.get_file(), ok])
	return ok


func _ensure_manifest() -> bool:
	if not _manifest.is_empty() and _manifest.has("packs"):
		return true
	if _manifest_loading:
		var waited := 0.0
		while _manifest_loading and waited < TIMEOUT_SEC:
			await get_tree().create_timer(0.05).timeout
			waited += 0.05
		return _manifest.has("packs")
	_manifest_loading = true

	# 加时间戳参数避免浏览器缓存旧 manifest（pack 文件名本身带内容哈希）
	var resp := await _http_get(MANIFEST_FILE + "?t=" + str(Time.get_unix_time_from_system()))
	_manifest_loading = false
	if bool(resp.get("ok", false)):
		var raw: String = (resp.get("body", PackedByteArray()) as PackedByteArray).get_string_from_utf8()
		var parsed: Variant = JSON.parse_string(raw)
		if parsed is Dictionary and (parsed as Dictionary).has("packs"):
			_manifest = parsed
			DirAccess.open("user://").make_dir_recursive("packs")
			var f := FileAccess.open(CACHE_DIR + "/manifest.json", FileAccess.WRITE)
			if f != null:
				f.store_string(raw)
				f.close()
			return true

	# 网络失败时尝试本地缓存 manifest（离线二次进入）
	if FileAccess.file_exists(CACHE_DIR + "/manifest.json"):
		var cf := FileAccess.open(CACHE_DIR + "/manifest.json", FileAccess.READ)
		if cf != null:
			var cached: Variant = JSON.parse_string(cf.get_as_text())
			cf.close()
			if cached is Dictionary and (cached as Dictionary).has("packs"):
				_manifest = cached
				return true
	return false


func _http_get(url: String) -> Dictionary:
	var http := HTTPRequest.new()
	add_child(http)
	var full_url := _abs_url(url)
	var err := http.request(full_url)
	if err != OK:
		http.queue_free()
		print("[PackLoader] HTTPRequest rejected (%d): %s" % [err, full_url])
		return {"ok": false, "body": PackedByteArray()}
	var state := {"done": false, "ok": false, "body": PackedByteArray()}
	http.request_completed.connect(func(res: int, code: int, _h: PackedStringArray, bytes: PackedByteArray) -> void:
		if not state["done"]:
			state["done"] = true
			state["ok"] = res == HTTPRequest.RESULT_SUCCESS and code == 200
			state["body"] = bytes
	, CONNECT_ONE_SHOT)
	get_tree().create_timer(TIMEOUT_SEC).timeout.connect(func() -> void:
		if not state["done"]:
			state["done"] = true
			state["ok"] = false
			if is_instance_valid(http):
				http.cancel_request()
	, CONNECT_ONE_SHOT)
	while not state["done"]:
		await get_tree().process_frame
	http.queue_free()
	return {"ok": state["ok"], "body": state["body"]}


## 把相对包路径转为绝对 URL：Godot Web HTTPRequest 不支持空 scheme 的相对 URL。
func _abs_url(rel: String) -> String:
	if rel.begins_with("http://") or rel.begins_with("https://"):
		return rel
	if OS.has_feature("web"):
		var base := str(JavaScriptBridge.eval("window.location.origin + window.location.pathname.replace(/[^/]*$/, '')", true))
		return base + rel.trim_prefix("/")
	return rel


func _bytes_sha256(data: PackedByteArray) -> String:
	var ctx := HashingContext.new()
	ctx.start(HashingContext.HASH_SHA256)
	ctx.update(data)
	return ctx.finish().hex_encode()
