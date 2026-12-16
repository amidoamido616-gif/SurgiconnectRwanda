"""OpenAPI contracts for the multi-operation workflow views."""
from django.db import DatabaseError
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from .models import Hospital


class BearerScheme(OpenApiAuthenticationExtension):
    target_class = "care.security.AccountAuthentication"
    name = "bearerAuth"

    def get_security_definition(self, auto_schema):
        return {"type": "http", "scheme": "bearer", "bearerFormat": "JWT"}


def fields(names, required=""):
    data = {"type": "object", "properties": {}}
    for name in names.split():
        key, _, kind = name.partition(":")
        attr = {"type": kind or "string"}
        if key in ("password", "otp", "code"):
            attr["writeOnly"] = True
        if kind == "array":
            attr["items"] = {"type":"string" if key=="services" else "object"}
        data["properties"][key] = attr
    if required:
        data["required"] = required.split()
    return data


def array(item):
    return {"type":"array", "items":item}


MESSAGE = fields("detail")
SESSION = fields("access refresh user:object")
PROFILE = fields("id:integer username first_name last_name full_name role hospital:integer language verification avatar patient_code profession")
ENROLLMENT = fields("role username first_name last_name email phone hospital:integer channel intake gender birth "
                    "id_type identification address province district sector cell village insurance membership "
                    "emergency_name emergency_phone relationship terms:boolean privacy:boolean license_number "
                    "specialization credentials profession name category source facility_id contact_email specialties "
                    "equipment authorized_staff beds:integer theatres:integer reference", "role")
CARE = fields("operation waiting:integer id:integer stage status text due image token username expires reference rating:integer", "operation")
MANAGE = fields("operation id:integer username first_name last_name role hospital:integer email reference until "
                "license_number record:integer confirmed:boolean support_access","operation")


@extend_schema(auth=[], responses={200:fields("status database"),503:fields("status database")},
               description="Readiness probe. Reads the hospital table without returning records.")
@api_view(["GET"])
@permission_classes([AllowAny])
def readiness(request):
    try:
        Hospital.objects.exists()
    except DatabaseError:
        return Response({"status":"unavailable","database":"unavailable"}, status=503)
    return Response({"status":"ok","database":"connected"})


def canonical(endpoints):
    # Aliases remain operational. Never present a forbidden clinical write as a supported method.
    result = []
    for endpoint in endpoints:
        path, _, verb, callback = endpoint
        if not path.startswith("/api/v1/"):
            continue
        action = getattr(callback,"actions",{}).get(verb.lower())
        view = callback.cls
        if action in ("create","update","partial_update","destroy") and hasattr(view,"writers"):
            if not view.writers or action=="destroy" and not view.allow_delete:
                continue
            if action in ("update","partial_update") and path.split("/")[3] in ("waiting","referrals","appointments"):
                continue
        result.append(endpoint)
    return result


QUERIES = {
    "locations":"province district sector cell",
    "identity":"view search role state ordering page page_size",
    "care":"waiting matches document proxy open",
    "hospitals":"province active", "rooms":"available", "doctors":"available", "specialties":"public",
    "resources":"maintenance", "notifications":"read", "registry":"status", "assessments":"status", "support":"status", "waiting":"status hospital_id",
    "appointments":"status", "referrals":"status", "slots":"open", "replacements":"status",
}
ACTIONS = {
    "appointments/{id}/transition":fields("operation reason outcome room:integer surgeon:integer start end campaign:integer","operation"),
    "assessments/{id}/review":fields("status response","status response"),
    "referrals/{id}/review":fields("approve:boolean","approve"),
    "waiting/{id}/review":fields("approve:boolean priority:integer ready:boolean reason","approve priority ready reason"),
    "registry/{id}/verify":fields("decision code","decision"),
    "replacements/{id}/decision":fields("operation","operation"),
    "appointments":fields("waiting:integer room:integer surgeon:integer start end campaign:integer","waiting room surgeon start end"),
    "assessments":fields("destination:integer patient_reference assessment","destination patient_reference assessment"),
    "support":fields("topic email message","topic message"),
    "waiting":fields("patient:integer hospital:integer procedure:integer priority:integer","patient hospital procedure"),
    "referrals":fields("waiting:integer destination:integer","waiting destination"),
    "auth/demo":fields("role","role"),
    "auth/login":fields("username password otp workspace remember:boolean","username password"),
    "auth/refresh":fields("refresh","refresh"),
    "auth/recovery-code":fields("challenge code","challenge code"),
    "auth/register":ENROLLMENT,"auth/verify":fields("challenge code password resend:boolean","challenge"),
    "auth/picture":fields("image","image"),"identity":MANAGE,"care":CARE,
    "preferences":fields("enabled:boolean","enabled"),
}
NO_BODY = {"support/{id}/resolve","notifications/{id}/mark_read","notifications/{id}/mark_unread","auth/resume"}
NOTES = {
    "care":"Patient or assigned clinician. Hospital admins handle local complaints, identity checks and grants only. GET without parameters returns a summary. Use waiting for the case, with matches=1 or document ID for options or scans. Use proxy for a reviewed grant. POST operations: progress, instruction, follow_up, message, document, booking_request, withdraw_booking, cancel_follow_up, complaint, response, survey, pass, check, grant, authorize, revoke. Withdraw an unbooked request or cancel a future reminder with waiting and id. Only its author can cancel it.",
    "identity":"Super administrator, local hospital administrator or Ministry reviewer. GET view is users, history, audit, referral or assessment. POST operation is invite, resend, role, suspend, restore, license, renew, affiliation, reject, link, patient, assessment, referral or support_access. Super administrators can set direct Ministry support_access to none, view or resolve.",
    "auth/register":"Public patient, doctor or facility request. Surgeons use doctor with profession=surgeon. Full intake uses intake=full. Use intake=resume_patient with original username, phone and email to resume a pending patient signup. Matching pending patient retries resume the original registration without changing saved details. Hospital administrators may assist patients. No privileged role self-assignment.",
    "auth/login":"Use a username or unique email address in username, plus the password. Staff require a current authenticator otp. Remember sets an HttpOnly cookie.",
    "auth/resume":"Requires a same-origin request, sc_session cookie and X-SurgiConnect header set to resume.",
    "auth/verify":"Send the challenge and code. Patients also supply a password. Use resend=true to request another code.",
    "auth/reset/complete":"Use purpose password or activation, token and new password. To enrol staff first request enroll=true with the activation token, then submit the authenticator otp.",
    "locations":"Supply successive parent names to list the next administrative level.",
    "reports":"Ministry aggregates or own-hospital administrator. Optional export=csv, xlsx or pdf.",
    "appointments/{id}/transition":"Use confirm, request_cancellation, cancel with reason, start, complete with outcome or reschedule with booking fields.",
    "registry/{id}/verify":"Ministry only. Approve with decision=approve and code, or send decision=reject.",
    "replacements/{id}/decision":"Staff offer or reject. The linked patient may accept or decline.",
    "support":"Anyone may submit. Only Ministry users with the support permission can read tickets.",
}
EXAMPLES = {
    "auth/login":({"username":"example.patient","password":"<private password>"},{"access":"<access>","refresh":"<refresh>","user":{"role":"patient","id":1}}),
    "equipment":({"name":"Training monitor"},{"id":17,"name":"Training monitor"}),
    "equipment/{id}":({"name":"Updated training monitor"},{"id":17,"name":"Updated training monitor"}),
    "referrals":({"waiting":4,"destination":2},{"id":8,"waiting":4,"destination":2,"source":1,"status":"pending"}),
    "health":(None,{"status":"ok","database":"connected"}),
    "care":({"operation":"message","waiting":4,"text":"Please confirm my visit."},{"detail":"Saved successfully."}),
    "auth/verify":({"challenge":"<uuid>","code":"<code>","password":"<new password>"},{"state":"active","detail":"Contact verified."}),
}
PUBLIC={"public","locations","health","auth/register","auth/facilities","auth/reset","auth/reset/complete",
        "auth/verify","auth/recovery-code","auth/login","auth/refresh","auth/resume","auth/demo"}


RESPONSES = {
    ("get","appointments/{id}/history"):array(fields("status start end created_at")),
    ("get","campaigns/{id}/performance"):array(fields("status total:integer")),
    ("get","registry/{id}/application"):fields("source facility_id contact_email specialties equipment authorized_staff phone beds:integer theatres:integer"),
    ("get","waiting/{id}/history"):array(fields("priority:integer reason created_at")),
    ("get","waiting/{id}/matching"):array(fields("id:integer name province same_district:boolean next_slot")),
    ("post","support/{id}/resolve"):fields("status"),
    ("post","support"):fields("reference"),
    ("post","auth/reset"):fields("challenge detail"),
    ("post","auth/refresh"):fields("access refresh"),
    ("post","auth/login"):SESSION,
    ("get","auth/profile"):PROFILE,
    ("patch","auth/profile"):PROFILE,
    ("get","care"):{"anyOf":[fields("cases:array agenda:object alerts:object verified registered linked:boolean grants:array support:array"),
        fields("id:integer status priority name hospital stages:array activity:array appointments:array latest:object"),
        fields("image"),array(fields("id:integer name province district services:array verified covered:boolean"))]},
    ("get","identity"):{"anyOf":[fields("count:integer next previous results:array summary:object"),
                                    array({"type":"integer"})]},
}


def enrich(result, generator, request, public):
    from config.urls import router
    roles = {prefix: [str(r) for r in view.writers] for prefix,view,_ in router.registry if hasattr(view,"writers")}
    for url, methods in result["paths"].items():
        path=url.removeprefix("/api/v1/").rstrip("/")
        group=path.split("/")[0]
        for verb, op in methods.items():
            op["tags"]=[group]
            op["summary"]=op.get("summary") or op["operationId"].replace("_"," ").removeprefix("api_v1_").capitalize()
            if path in PUBLIC or (path=="support" and verb=="post"):
                op["security"]=[]
            else:
                op["security"]=[{"bearerAuth":[]}]
            if path in NOTES:
                op["description"]=NOTES[path]
            elif group in roles and verb!="get" and len(path.split("/"))<=2:
                op["description"]="Permitted writers within scope: "+", ".join(roles[group])+"."
            if verb=="get" and path in QUERIES:
                for key in QUERIES[path].split():
                    if not any(p["name"]==key for p in op.get("parameters",[])):
                        kind="integer" if key in ("page","page_size","waiting","document","proxy","hospital_id") else "string"
                        op.setdefault("parameters",[]).append({"name":key,"in":"query","schema":{"type":kind}})
            if path=="auth/resume":
                op["parameters"]=[{"name":"X-SurgiConnect","in":"header","required":True,"schema":{"type":"string","enum":["resume"]}},
                                  {"name":"sc_session","in":"cookie","required":True,"schema":{"type":"string"}}]
            if verb=="post" and path in ACTIONS:
                op["requestBody"]={"required":True,"content":{"application/json":{"schema":ACTIONS[path]}}}
            if path in NO_BODY:
                op.pop("requestBody",None)
            responses=op["responses"]
            if group in roles:
                responses.setdefault("503", {"description":"Database temporarily unavailable."})
            if verb=="post" and "/{id}/" in path and "201" in responses:
                responses["200"]=responses.pop("201")
            if verb=="post" and path in ("auth/register","identity"):
                responses["201"]={"description":"Facility submitted or staff invitation created."}
            if (verb,path) in RESPONSES:
                success=responses.get("200",responses.get("201"))
                success["content"]={"application/json":{"schema":RESPONSES[verb,path]}}
            if path=="reports":
                for mime in ("application/pdf","text/csv","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"):
                    responses["200"]["content"][mime]={"schema":{"type":"string","format":"binary"}}
            if path=="auth/demo":
                responses["404"]={"description":"Training login disabled."}
            if path in EXAMPLES and (verb!="get" or path=="health") and verb!="delete":
                sample,output=EXAMPLES[path]
                if sample and "requestBody" in op:
                    op["requestBody"]["content"]["application/json"]["example"]=sample
                ok=responses.get("200",responses.get("201",{}))
                if "application/json" in ok.get("content",{}):
                    ok["content"]["application/json"]["example"]=output
            if path!="health":
                responses.setdefault("400",{"description":"Invalid input, invalid transition or invalid filter."})
            if op["security"] or group=="auth":
                responses.setdefault("401",{"description":"Invalid or expired credentials."})
                responses.setdefault("403",{"description":"Insufficient permission."})
            if "{id}" in path:
                responses.setdefault("404",{"description":"No visible record with this ID."})
            if group=="auth" or path=="support":
                responses.setdefault("429",{"description":"Request throttled."})
    return result


def swagger(request):
    from django.http import HttpResponse
    return HttpResponse("""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SurgiConnect Rwanda | API reference</title>
<link rel="stylesheet" href="/api/v1/docs/swagger-ui.css"></head>
<body style="margin:0"><header style="background:#073b4c;color:white;font:16px system-ui;padding:18px 5%">
<strong>SurgiConnect Rwanda</strong> &nbsp; / &nbsp; API reference &nbsp; · &nbsp;
<a style="color:white" href="/api/v1/openapi.json">OpenAPI JSON</a> &nbsp; · &nbsp;
<a style="color:white" href="/api/v1/health/">Database health</a></header>
<main id="swagger-ui"></main><script src="/api/v1/docs/swagger-ui-bundle.js"></script>
<script src="/api/v1/docs/initialize.js"></script></body></html>""")


def swagger_asset(request, asset):
    from importlib.resources import files
    from django.http import Http404, HttpResponse, FileResponse
    if asset == "initialize.js":
        return HttpResponse("""SwaggerUIBundle({url:'/api/v1/openapi.json',dom_id:'#swagger-ui',
          deepLinking:true,validatorUrl:null,persistAuthorization:false,filter:true,
          docExpansion:'none',displayRequestDuration:true,defaultModelsExpandDepth:-1})""",
          content_type="application/javascript")
    types = {"swagger-ui.css":"text/css", "swagger-ui-bundle.js":"application/javascript"}
    if asset not in types:
        raise Http404()
    source=files("drf_spectacular_sidecar").joinpath("static","drf_spectacular_sidecar","swagger-ui-dist",asset)
    return FileResponse(source.open("rb"), content_type=types[asset])
