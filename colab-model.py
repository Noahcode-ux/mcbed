"""Load the Bedrock chat model in an existing notebook kernel. No network listener."""
def _mcbed_load_v1():
    import os
    import subprocess
    import sys
    from huggingface_hub import hf_hub_download

    deps = "/content/.mcbed/deps"
    if deps not in sys.path:
        sys.path.insert(0, deps)
    if not os.path.isfile(deps + "/llama_cpp/__init__.py"):
        os.makedirs(deps, exist_ok=True)
        subprocess.run([
            sys.executable, "-m", "pip", "install", "--quiet", "--no-input",
            "--disable-pip-version-check", "--only-binary=:all:", "--no-deps",
            "--target", deps, "--extra-index-url",
            "https://abetlen.github.io/llama-cpp-python/whl/cpu",
            "llama-cpp-python==0.3.38", "diskcache==5.6.3"
        ], capture_output=True, check=True, timeout=100)
    from llama_cpp import Llama
    weights = hf_hub_download(
        repo_id="Qwen/Qwen2.5-1.5B-Instruct-GGUF",
        filename="qwen2.5-1.5b-instruct-q4_k_m.gguf",
        revision="91cad51170dc346986eccefdc2dd33a9da36ead9",
        token=False,
    )
    return Llama(model_path=weights, n_ctx=1024, n_batch=128, n_threads=2,
                 n_threads_batch=2, n_gpu_layers=0, verbose=False, chat_format="chatml")


def _mcbed_chat_v1(encoded):
    import base64
    import json
    # The encoded string is untrusted data. It never becomes executable code.
    messages = json.loads(base64.b64decode(encoded, validate=True).decode())
    if not isinstance(messages, list) or len(messages) not in (2, 4):
        raise ValueError("Unexpected chat input")
    roles = ["system", "user", "assistant", "user"][:len(messages)]
    for item, role in zip(messages, roles):
        if set(item) != {"role", "content"} or item["role"] != role:
            raise ValueError("Unexpected role")
        if not isinstance(item["content"], str) or len(item["content"]) > 900:
            raise ValueError("Unexpected chat length")
    result = _mcbed_model.create_chat_completion(
        messages=messages, temperature=0.5, max_tokens=38, stop=["\n"]
    )["choices"][0]
    text = result["message"]["content"] if result["finish_reason"] == "stop" else "SKIP"
    print("MCBED_REPLY_" + base64.b64encode(text.encode()).decode())


if globals().get("_mcbed_model") is None:
    _mcbed_model = _mcbed_load_v1()
print("MCBED_READY_V1")
