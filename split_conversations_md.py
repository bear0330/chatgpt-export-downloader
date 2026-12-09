import json
import os
import re
from pathlib import Path
from urllib.parse import quote


def sanitize_filename(name):
    name = str(name or "").strip()
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name).rstrip(". ")
    # Windows also reserves these device names, even when an extension is present.
    if name.upper() in {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}:
        name = f"_{name}"
    return (name or "Untitled Conversation")[:180]


def output_path(output_dir, title, used_names):
    """Use the conversation title while preventing accidental overwrites."""
    candidate = output_dir / f"{sanitize_filename(title)}.md"
    index = 2
    while candidate.name.casefold() in used_names:
        candidate = output_dir / f"{sanitize_filename(title)} ({index}).md"
        index += 1
    used_names.add(candidate.name.casefold())
    return candidate


def load_conversations(base_dir):
    """Support both the old single JSON export and current split exports."""
    single_file = base_dir / "conversations.json"
    input_files = [single_file] if single_file.exists() else sorted(base_dir.glob("conversations-*.json"))
    if not input_files:
        raise FileNotFoundError("No conversations.json or conversations-*.json files found")
    conversations = []
    for input_file in input_files:
        data = json.loads(input_file.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            data = data.get("conversations", [])
        if not isinstance(data, list):
            raise ValueError(f"{input_file.name} does not contain a conversation list")
        conversations.extend(data)
    return conversations, input_files


def load_message_attachments(base_dir):
    """Read ChatGPT's message-id-to-file mapping without loading chat.html's conversations."""
    chat_file = base_dir / "chat.html"
    if not chat_file.exists():
        return {}
    marker = "var assetsJson = "
    with chat_file.open("r", encoding="utf-8") as source:
        for line in source:
            if marker in line:
                return json.loads(line.split(marker, 1)[1].strip().rsplit(";", 1)[0])
    return {}


def attachment_markdown(message_id, attachments, display_names):
    filenames = attachments.get(message_id, [])
    if not filenames:
        return []
    lines = ["", "Attachments:"]
    for filename in dict.fromkeys(filenames):
        label = display_names.get(filename, filename).replace("[", "\\[").replace("]", "\\]")
        lines.append(f"- [{label}](../{quote(filename)})")
    return lines


def extract_messages(conversation, attachments, display_names):
    messages = []
    mapping = conversation.get("mapping", {})
    current_node = conversation.get("current_node")
    while current_node and current_node in mapping:
        node = mapping[current_node]
        message = node.get("message")
        content = message.get("content", {}) if message else {}
        if content.get("parts") or message and message.get("id") in attachments:
            role = message.get("author", {}).get("role", "unknown")
            author = "ChatGPT" if role in ("assistant", "tool") else "You" if role == "user" else role.title()
            parts = []
            for part in content.get("parts", []):
                if isinstance(part, str) and part.strip():
                    parts.append(part)
                elif isinstance(part, dict) and part.get("text"):
                    parts.append(part["text"])
                elif isinstance(part, dict) and part.get("asset_pointer"):
                    parts.append(f"[Asset] {part['asset_pointer']}")
            if parts or message.get("id") in attachments:
                messages.append((author, "\n\n".join(parts), message.get("id")))
        current_node = node.get("parent")
    return list(reversed(messages))


def convert_to_markdown(conversation, attachments, display_names):
    lines = [f"# {conversation.get('title', 'Untitled Conversation')}", "", f"_Created: {conversation.get('create_time', '')}_", "", "---", ""]
    for author, content, message_id in extract_messages(conversation, attachments, display_names):
        lines.extend((f"### {author}", "", content.strip(), *attachment_markdown(message_id, attachments, display_names), "", "---", ""))
    return "\n".join(lines).strip() + "\n"


def main():
    base_dir = Path(__file__).parent
    try:
        data, input_files = load_conversations(base_dir)
    except (FileNotFoundError, ValueError, json.JSONDecodeError) as error:
        print(f"Could not load conversations: {error}")
        return
    output_dir = base_dir / "conversations_md"
    output_dir.mkdir(exist_ok=True)
    used_names = set()
    try:
        attachments = load_message_attachments(base_dir)
        names_file = base_dir / "conversation_asset_file_names.json"
        display_names = json.loads(names_file.read_text(encoding="utf-8")) if names_file.exists() else {}
    except (OSError, json.JSONDecodeError) as error:
        print(f"Warning: could not load attachment names: {error}")
        attachments, display_names = {}, {}
    print(f"Generating Markdown for {len(data)} conversations from {len(input_files)} file(s)...")
    for convo in data:
        path = output_path(output_dir, convo.get("title", "Untitled Conversation"), used_names)
        path.write_text(convert_to_markdown(convo, attachments, display_names), encoding="utf-8")
        create_time = convo.get("create_time")
        if isinstance(create_time, (int, float)):
            os.utime(path, (create_time, create_time))
        print(f"Saved: {path.name}")
    print("Done! Markdown files created in:", output_dir)


if __name__ == "__main__":
    main()
