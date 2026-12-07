#!/usr/bin/env python3
"""議事録データ（JSON）から、配布前の確認用プレビューと配布メールを作る。

使い方:
    python3 make_mail.py data/xxx.json 会議の種類 出力フォルダ

出力フォルダに作るもの:
    preview.md   … 議事録の全内容（議題ごとに結論→概要）
    popup.md     … 確認ポップアップの質問文に入れる内容（議題ごとに結論→概要・担当・期限・宛先）
    mail.html    … メール本文（HTML）
    mail.txt     … メール本文（テキスト版）
    to.txt       … 宛先メールアドレス（1行に1つ）。宛先表にない種類なら空
宛先は 宛先表.md から読む。
"""
import html
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def plain(s):
    return re.sub(r"\*\*(.+?)\*\*", r"\1", str(s))


def as_list(v):
    return v if isinstance(v, list) else [v]


def load_recipients(kind):
    text = open(os.path.join(HERE, "宛先表.md"), encoding="utf-8").read()
    addr = {n: m for n, m, note in re.findall(r"^\| (\S+) \| (\S+@\S+?)(（.*)? \|$", text, re.M)
            if "届かず" not in (note or "")}
    for k, people in re.findall(r"^\| ([^|]+?ミーティング) \| ([^|（]+)", text, re.M):
        if k.strip() == kind:
            names = [n.strip() for n in people.split("、") if n.strip()]
            return [(n, addr[n]) for n in names if n in addr], [n for n in names if n not in addr]
    return [], []


def main():
    data = json.load(open(sys.argv[1], encoding="utf-8"))
    kind, out = sys.argv[2], sys.argv[3]
    os.makedirs(out, exist_ok=True)
    rcpt, skipped = load_recipients(kind)
    title = f"【{kind}】{data['title']}"
    people = "、".join(plain(p) for p in data["participants"])

    # --- プレビュー（確認ポップアップ用） ---
    pv = [f"# {title}", "", f"日付：{data['date']}", f"参加者：{people}", "",
          "## 今日のポイント"]
    pv += [f"{i}. {plain(p)}" for i, p in enumerate(data["points"], 1)]
    pv += ["", "## やること"]
    pv += [f"- {plain(a['what'])}（{a.get('who', '未定')}／{a.get('due', '未定')}）" for a in data["actions"]]
    for i, a in enumerate(data["agendas"], 1):
        c = a.get("conclusion", {})
        pv += ["", f"## 議題{i} {plain(a['title'])}", "", "■ 結論"]
        pv += [f"- ✅ {plain(s)}" for s in c.get("done", [])] + [f"- △ 未決：{plain(s)}" for s in c.get("hold", [])]
        pv += ["", "■ 概要"] + [f"- {plain(s)}" for s in a["summary"]]
        if a.get("background"):
            pv += ["", "● 背景・現状"] + [f"- {plain(s)}" for s in a["background"]]
        if a.get("discussion"):
            pv += ["", "● 議論のポイント"]
            pv += [f"- 【{d[0]}】{plain(d[1])}" if isinstance(d, list) else f"- {plain(d)}" for d in a["discussion"]]
        pv += ["", f"● 責任者：{'、'.join(plain(x) for x in as_list(a.get('owner', '未定')))}",
               f"⏰ 期限：{'、'.join(plain(x) for x in as_list(a.get('due', '未定')))}"]
        pv += ["➡ 次の一手："] + [f"- □ {plain(s)}" for s in as_list(a.get("next", ["未定"]))]
        pv += ["⚠ リスク："] + [f"- {plain(s)}" for s in as_list(a.get("risks", ["特になし"]))]
        pv += ["❓ 未決："] + [f"- {plain(s)}" for s in as_list(a.get("open", ["特になし"]))]
    pv += ["", "## 送り先"]
    pv += [f"- {n}（{m}）" for n, m in rcpt] or ["- （宛先表にない種類のため送りません）"]
    pv += [f"- ※{n}さんはアドレスが届かないため送りません（正しいアドレス確認中）" for n in skipped]
    open(os.path.join(out, "preview.md"), "w", encoding="utf-8").write("\n".join(pv) + "\n")

    # --- ポップアップの質問文に入れる短い版（議題ごとに 結論→概要） ---
    pu = [f"{title}（{data['date']}）", f"参加者：{people}"]
    for i, a in enumerate(data["agendas"], 1):
        c = a.get("conclusion", {})
        pu += ["", f"■議題{i} {plain(a['title'])}", "【結論】"]
        pu += [f"・{plain(s)}" for s in c.get("done", [])] + [f"・未決：{plain(s)}" for s in c.get("hold", [])]
        pu += ["【概要】"] + [f"・{plain(s)}" for s in a["summary"]]
        who = "、".join(plain(x) for x in as_list(a.get("owner", "未定")))
        due = "、".join(plain(x) for x in as_list(a.get("due", "未定")))
        pu += [f"【担当／期限】{who}／{due}"]
    pu += ["", "送り先：" + ("、".join(f"{n} {m}" for n, m in rcpt) or "なし（宛先表にない種類）")]
    pu += [f"※{n}さんはアドレスが届かないため送りません" for n in skipped]
    pu += ["", "この内容で配布しますか？"]
    open(os.path.join(out, "popup.md"), "w", encoding="utf-8").write("\n".join(pu) + "\n")

    # --- メール本文 ---
    t = html.escape
    rows = "".join(
        f"<tr><td style='border:1px solid #c9d3e3;padding:6px'>{t(plain(a['what']))}</td>"
        f"<td style='border:1px solid #c9d3e3;padding:6px'>{t(plain(a.get('who', '未定')))}</td>"
        f"<td style='border:1px solid #c9d3e3;padding:6px'>{t(plain(a.get('due', '未定')))}</td></tr>"
        for a in data["actions"])
    def li(items):
        return "<ul style='margin:2px 0'>" + "".join(f"<li>{t(plain(x))}</li>" for x in items) + "</ul>"
    def disc(items):
        return li([f"【{d[0]}】{d[1]}" if isinstance(d, list) else d for d in items])
    agendas = ""
    for i, a in enumerate(data["agendas"], 1):
        c = a.get("conclusion", {})
        agendas += (f"<h3 style='color:#fff;background:#1a3d6d;padding:4px;margin:18px 0 4px'>議題{i}　{t(plain(a['title']))}</h3>"
            + ("<div style='background:#e3f4ea;padding:6px'><b>■ 結論</b>" + li(['✅ ' + x for x in c.get('done', [])] + ['△ 未決：' + x for x in c.get('hold', [])]) + "</div>" if (c.get('done') or c.get('hold')) else "")
            + "<div style='background:#fff6d6;padding:6px;margin-top:4px'><b>■ 概要</b>" + li(a["summary"]) + "</div>"
            + (f"<p style='margin:6px 0 0'><b>● 背景・現状</b></p>{li(a['background'])}" if a.get("background") else "")
            + (f"<p style='margin:6px 0 0'><b>● 議論のポイント</b></p>{disc(a['discussion'])}" if a.get("discussion") else "")
            + f"<p style='margin:6px 0 0'><b>● 責任者：</b>{t(plain('、'.join(as_list(a.get('owner', '未定')))))}　<b>⏰ 期限：</b>{t(plain('、'.join(as_list(a.get('due', '未定')))))}</p>"
            + f"<p style='margin:6px 0 0'><b>➡ 次の一手</b></p>{li(as_list(a.get('next', ['未定'])))}"
            + f"<p style='margin:6px 0 0'><b>⚠ リスク</b></p>{li(as_list(a.get('risks', ['特になし'])))}"
            + f"<p style='margin:6px 0 0'><b>❓ 未決</b></p>{li(as_list(a.get('open', ['特になし'])))}")
    body = f"""<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;line-height:1.6">
<p>お疲れさまです。{t(data['date'])}の{t(kind)}の議事録をお送りします。<br>詳しい内容は添付の議事録（HTMLファイル）をご覧ください。</p>
<table style="border-collapse:collapse;width:100%;margin:8px 0">
<tr><td style="background:#1a3d6d;color:#fff;padding:6px;width:18%"><b>会議</b></td><td style="background:#e8eef7;padding:6px"><b>{t(title)}</b></td></tr>
<tr><td style="background:#1a3d6d;color:#fff;padding:6px"><b>日付</b></td><td style="background:#e8eef7;padding:6px">{t(data['date'])}</td></tr>
<tr><td style="background:#1a3d6d;color:#fff;padding:6px"><b>参加者</b></td><td style="background:#e8eef7;padding:6px">{t(people)}</td></tr>
</table>
<h3 style="color:#1a3d6d;margin:16px 0 4px">■ 今日のポイント</h3>
<div style="background:#fff6d6;padding:8px">{''.join(f'<p style="margin:0">{i}. {t(plain(p))}</p>' for i, p in enumerate(data['points'], 1))}</div>
<h3 style="color:#1a3d6d;margin:16px 0 4px">✅ やること</h3>
<table style="border-collapse:collapse;width:100%"><tr style="background:#1a3d6d;color:#fff"><td style="padding:6px">やること</td><td style="padding:6px">だれが</td><td style="padding:6px">いつまで</td></tr>{rows}</table>
{agendas}
<p style="font-size:12px;color:#888;margin-top:16px">※Plaudの録音からClaudeが作成し、確認のうえお送りしています。推定の項目には「（推定）」と書いています。</p>
</div>"""
    open(os.path.join(out, "mail.html"), "w", encoding="utf-8").write(body)
    txt = [f"お疲れさまです。{data['date']}の{kind}の議事録をお送りします。", "", f"会議：{title}",
           f"日付：{data['date']}", f"参加者：{people}", "", "■ 今日のポイント"]
    txt += [f"{i}. {plain(p)}" for i, p in enumerate(data["points"], 1)]
    txt += ["", "■ やること"]
    txt += [f"・{plain(a['what'])}（{a.get('who', '未定')}／{a.get('due', '未定')}）" for a in data["actions"]]
    txt += ["", "詳しい内容は添付の議事録をご覧ください。"]
    open(os.path.join(out, "mail.txt"), "w", encoding="utf-8").write("\n".join(txt) + "\n")
    open(os.path.join(out, "to.txt"), "w", encoding="utf-8").write("".join(m + "\n" for _, m in rcpt))


if __name__ == "__main__":
    main()
