"""Run only on the dedicated loopback training deployment. No external packages."""
import json
import uuid
from pathlib import Path
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler
from urllib.error import HTTPError

ORIGIN = "http://127.0.0.1:8081/api/v1/"
REPORT = Path(__file__).resolve().parents[1] / "docs" / "testing-report.md"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


client = build_opener(ProxyHandler({}), NoRedirect())
rows = []


def check(method, route, expected, payload=None, token=None, label=None):
    headers = {"Content-Type":"application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    request = Request(ORIGIN + route, data=json.dumps(payload).encode() if payload is not None else None,
                      headers=headers, method=method)
    try:
        response = client.open(request, timeout=60)
    except HTTPError as exc:
        response = exc
    with response:
        body = response.read()
        result = json.loads(body) if body and response.headers.get_content_type().endswith("json") else {}
        status = response.status
    rows.append([label or route, method, route, expected, status, "Pass" if status == expected else "Fail"])
    print(method, route, status)
    if status != expected:
        raise AssertionError(f"{method} {route} expected {expected}, received {status}")
    return result


def main():
    if check("GET","public/",200).get("demo") is not True:
        raise RuntimeError("Assessment requires fictional training mode.")
    if check("GET","health/",200).get("database") != "connected":
        raise RuntimeError("Database unavailable")
    check("GET","docs/",200)
    schema=check("GET","openapi.json",200)
    assert "bearerAuth" in schema["components"]["securitySchemes"]
    check("GET","equipment/",401,label="Unauthenticated")
    check("POST","auth/login/",401,{"username":"assessment-nonexistent","password":"invalid"},label="Invalid login")
    patient=check("POST","auth/demo/",200,{"role":"patient"},label="Training patient")
    check("POST","equipment/",403,{"name":"Denied"},patient["access"],"Patient cannot write catalogue")
    check("GET","identity/",403,token=patient["access"],label="Patient cannot manage users")
    staff=check("POST","auth/demo/",200,{"role":"ministry"},label="Training Ministry account")
    token=staff["access"]
    check("GET","auth/profile/",200,token=token)
    check("POST","equipment/",400,{"name":""},token,"Required field")
    name="ITLAD701-"+uuid.uuid4().hex[:12]
    created=check("POST","equipment/",201,{"name":name},token,"Create unique item")
    route=f"equipment/{created['id']}/"
    try:
        assert check("GET",route,200,token=token,label="Read")["name"]==name
        check("POST","equipment/",400,{"name":name},token,"Duplicate rejected")
        assert check("PUT",route,200,{"name":name+"-replaced"},token,"Replace")["name"]==name+"-replaced"
        assert check("PATCH",route,200,{"name":name+"-patched"},token,"Partial update")["name"]==name+"-patched"
        assert check("GET","equipment/?search="+name,200,token=token,label="Search database")["count"]==1
    finally:
        check("DELETE",route,204,token=token,label="Delete only the test item")
    check("GET",route,404,token=token,label="Confirm removal")
    check("POST","auth/logout/",204,{"refresh":staff["refresh"]},token,"Logout")
    check("GET","auth/profile/",401,token=token,label="Revoked token")
    print(f"{len(rows)} HTTP checks completed")


if __name__=="__main__":
    try:
        main()
    finally:
        report=["# ITLAD701 HTTP test evidence","","Local Waitress deployment at "+ORIGIN+
                " with a separate SQLite training database. No external hosting or production credentials were tested.",
                "", "Reproduce with python deployment/check_assessment.py while the assessment service is running. "
                "Successful runs leave audit history and remove only the temporary equipment record.",
                "", "| Check | Method | Relative URL | Expected | Actual | Result |",
                "|---|---|---|---:|---:|---|"]
        report.extend("| "+" | ".join(map(str,row))+" |" for row in rows)
        REPORT.write_text("\n".join(report)+"\n", encoding="utf-8")
