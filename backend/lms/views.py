import re
from datetime import date, datetime, timedelta
from django.utils import timezone
from rest_framework.views import APIView
from django.db import transaction
from rest_framework import serializers as drf
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db.models import Q
from rest_framework.exceptions import PermissionDenied
from core.api import Base, build_serializer
from core.permissions import linked_of, role_kind
from . import models as m

CourseS = build_serializer(m.Course); TopicS = build_serializer(m.Topic); StaffS = build_serializer(m.Staff, read_only=("staff_code",))
StudentS = build_serializer(m.Student, read_only=("student_code",)); BatchS = build_serializer(m.Batch); EnrollmentS = build_serializer(m.Enrollment)
AttendanceS = build_serializer(m.Attendance); SessionS = build_serializer(m.ClassSession); MaterialS = build_serializer(m.Material)
AssignmentS = build_serializer(m.Assignment); AssessmentS = build_serializer(m.Assessment, read_only=("grade",))
FeeS = build_serializer(m.Fee, read_only=("paid", "status", "last_payment_on"), extra={"balance": drf.SerializerMethodField(), "get_balance": lambda self, o: o.total - o.paid}, extra_fields=("balance",))
CertificateS = build_serializer(m.Certificate, read_only=("certificate_no",)); AnnouncementS = build_serializer(m.Announcement)
_who = lambda f: (lambda self, o: ((getattr(o, f).first_name or getattr(o, f).username) if getattr(o, f) else ""))
ClosureS = build_serializer(m.TopicClosure, read_only=("closed_by",), extra={"closed_by_name": drf.SerializerMethodField(), "get_closed_by_name": _who("closed_by")}, extra_fields=("closed_by_name",))
NoteS = build_serializer(m.ClassNote, read_only=("posted_by",), extra={"posted_by_name": drf.SerializerMethodField(), "get_posted_by_name": _who("posted_by")}, extra_fields=("posted_by_name",))


def _batch_validate(self, attrs):
    cur = self.instance
    mode = attrs.get("mode", cur.mode if cur else "Online")
    link = attrs.get("meet_link", cur.meet_link if cur else "")
    if mode == "Online" and not str(link).strip():
        raise drf.ValidationError({"meet_link": "Google Meet link is required for an online batch."})
    return attrs


BatchS.validate = _batch_validate

# ---------- who sees what ----------
# Admin / custom levels see everything their permissions allow. The built-in portal levels are scoped to their own data:
#   Student  -> only their own enrolments, batches, classes, attendance, assignments, results, fees, certificates
#   Trainer  -> only the batches they teach, those batches' students, classes, attendance, assignments, results
def scoped(qs, user, key):
    kind = role_kind(user)
    if kind not in ("student", "trainer"):
        return qs
    lid = linked_of(user)
    if not lid:
        return qs.none()
    if key == "announcements":
        return qs.filter(audience__in=("Everyone", "Students" if kind == "student" else "Staff"), status="Active")
    if kind == "student":
        rules = {"students": Q(id=lid), "enrollments": Q(student_id=lid), "batches": Q(enrollments__student_id=lid), "courses": Q(batches__enrollments__student_id=lid),
                 "topics": Q(course__batches__enrollments__student_id=lid), "staff": Q(batches__enrollments__student_id=lid), "attendance": Q(student_id=lid),
                 "sessions": Q(batch__enrollments__student_id=lid), "materials": Q(course__batches__enrollments__student_id=lid), "assignments": Q(batch__enrollments__student_id=lid),
                 "assessments": Q(student_id=lid), "fees": Q(student_id=lid), "certificates": Q(student_id=lid),
                 "closures": Q(batch__enrollments__student_id=lid), "notes": Q(batch__enrollments__student_id=lid)}
    else:
        rules = {"students": Q(enrollments__batch__staff_id=lid), "enrollments": Q(batch__staff_id=lid), "batches": Q(staff_id=lid), "courses": Q(batches__staff_id=lid),
                 "topics": Q(course__batches__staff_id=lid), "staff": Q(id=lid), "attendance": Q(batch__staff_id=lid), "sessions": Q(batch__staff_id=lid),
                 "materials": Q(course__batches__staff_id=lid), "assignments": Q(batch__staff_id=lid), "assessments": Q(batch__staff_id=lid),
                 "closures": Q(batch__staff_id=lid), "notes": Q(batch__staff_id=lid)}
    q = rules.get(key)
    return qs.filter(q).distinct() if q is not None else qs.none()


class ScopedVS(Base):
    scope_key = ""

    def get_queryset(self):
        return scoped(super().get_queryset(), self.request.user, self.scope_key)

    def _check(self, ser):
        """A trainer may only write into their own batches/courses, and only for students enrolled in that batch."""
        u = self.request.user
        d0 = ser.validated_data
        if d0.get("topic") is not None and d0.get("batch") is not None and d0["topic"].course_id != d0["batch"].course_id:
            raise drf.ValidationError({"detail": "That topic does not belong to this batch's course."})
        if role_kind(u) != "trainer":
            return
        lid, d = linked_of(u), ser.validated_data
        b, c, st = d.get("batch"), d.get("course"), d.get("student")
        if b is not None and b.staff_id != lid:
            raise PermissionDenied("You can only manage your own batches.")
        if c is not None and not m.Batch.objects.filter(staff_id=lid, course=c).exists():
            raise PermissionDenied("You can only manage materials for courses you teach.")
        if st is not None and b is not None and not m.Enrollment.objects.filter(student=st, batch=b).exists():
            raise PermissionDenied("That student is not enrolled in this batch.")

    def perform_create(self, ser):
        self._check(ser); super().perform_create(ser)

    def perform_update(self, ser):
        self._check(ser); super().perform_update(ser)


def make_scoped(model, ser, screen, key, lookup=False):
    return type(f"{model.__name__}VS", (ScopedVS,), {"queryset": model.objects.all(), "serializer_class": ser, "screen": screen, "lookup": lookup, "scope_key": key,
                                                    "read_screens": (), "perm_actions": {}})


# make_scoped(model, serializer, screen needed to WRITE, scope key, readable "lookup" data)
TopicVS = make_scoped(m.Topic, TopicS, "courses", "topics", True)
StaffVS = make_scoped(m.Staff, StaffS, "staff", "staff", True); StudentVS = make_scoped(m.Student, StudentS, "students", "students", True)
BatchVS = make_scoped(m.Batch, BatchS, "batches", "batches", True); EnrollmentVS = make_scoped(m.Enrollment, EnrollmentS, "enrollment", "enrollments", True)
SessionVS = make_scoped(m.ClassSession, SessionS, "schedule", "sessions", True); MaterialVS = make_scoped(m.Material, MaterialS, "materials", "materials", True)
AssignmentVS = make_scoped(m.Assignment, AssignmentS, "assignments", "assignments"); AssessmentVS = make_scoped(m.Assessment, AssessmentS, "assessments", "assessments")
CertificateVS = make_scoped(m.Certificate, CertificateS, "certificates", "certificates"); AnnouncementVS = make_scoped(m.Announcement, AnnouncementS, "announcements", "announcements", True)


TOPIC_RE = re.compile(r"^\s*(\d+(?:\.\d+)+)[\.\)]?\s+(.+?)\s*$")  # 1.1 Title / 2.3.1 Title
MODULE_RE = re.compile(r"^\s*(\d+)[\.\)]\s*(.+?)\s*$")           # 1. Title
COUNT_RE = re.compile(r"^\s*\d+\s+topics?\s*$", re.I)                # "12 topics" lines are ignored


def parse_outline(text):
    """'1. Module' / '1.1 Topic' / '1.1.1 Sub-topic' lines -> [(depth, title)]. Anything else is skipped."""
    items, skipped = [], 0
    for line in text.splitlines():
        if not line.strip() or COUNT_RE.match(line):
            continue
        t = TOPIC_RE.match(line)
        if t:
            items.append((t.group(1).count("."), t.group(2))); continue
        mo = MODULE_RE.match(line)
        if mo:
            items.append((0, mo.group(2))); continue
        skipped += 1
    return items, skipped


class CourseVS(ScopedVS):
    queryset = m.Course.objects.all(); serializer_class = CourseS; screen = "courses"; lookup = True; scope_key = "courses"; read_screens = (); perm_actions = {"syllabus_import": "edit"}

    @action(detail=True, methods=["post"], url_path="syllabus-import")
    @transaction.atomic
    def syllabus_import(self, request, pk=None):
        """Paste a numbered outline (1. Module / 1.1 Topic ...) and the whole syllabus tree is created. mode=replace clears the old tree first."""
        course = self.get_object(); items, skipped = parse_outline(request.data.get("text", ""))
        if not items: raise drf.ValidationError({"detail": "No numbered lines found. Use '1. Module name' and '1.1 Topic name'."})
        if request.data.get("mode") == "replace": m.Topic.objects.filter(course=course).delete()
        last, counter, mods, tops = {}, {}, 0, 0
        base = {None: m.Topic.objects.filter(course=course, parent=None).count()}
        for depth, title in items:
            parent = last.get(depth - 1) if depth else None
            if depth and parent is None: skipped += 1; continue
            key = parent.id if parent else None
            pos = counter.get(key, base.get(key, 0)); counter[key] = pos + 1
            node = m.Topic.objects.create(course=course, parent=parent, position=pos, title=title[:250]); last[depth] = node
            for d in [d for d in last if d > depth]: del last[d]
            mods += depth == 0; tops += depth > 0
        return Response({"modules": mods, "topics": tops, "skipped": skipped})


CourseVS.__name__ = "CourseVS"


class AttendanceVS(ScopedVS):
    serializer_class = AttendanceS; screen = "attendance"; lookup = True; perm_actions = {"bulk": "add"}; scope_key = "attendance"; read_screens = ()

    def get_queryset(self):
        qs = scoped(m.Attendance.objects.all(), self.request.user, "attendance")
        if self.action == "list":
            qs = qs.filter(date__gte=date.today() - timedelta(days=int(self.request.query_params.get("days", 90))))
        return qs

    @action(detail=False, methods=["post"])
    def bulk(self, request):
        """Save a whole class roster for one batch + day."""
        batch_id, day, entries = request.data.get("batch_id"), request.data.get("date"), request.data.get("entries", [])
        if not batch_id or not day: raise drf.ValidationError({"detail": "batch_id and date are required"})
        if role_kind(request.user) == "trainer" and not m.Batch.objects.filter(pk=batch_id, staff_id=linked_of(request.user)).exists():
            raise PermissionDenied("You can only mark attendance for your own batches.")
        with transaction.atomic():
            m.Attendance.objects.filter(batch_id=batch_id, date=day).delete()
            m.Attendance.objects.bulk_create([m.Attendance(batch_id=batch_id, student_id=e["student_id"], date=day, status=e["status"]) for e in entries])
        return Response({"saved": len(entries)})


class FeeVS(ScopedVS):
    queryset = m.Fee.objects.all(); serializer_class = FeeS; screen = "fees"; perm_actions = {"pay": "edit"}; scope_key = "fees"

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def pay(self, request, pk=None):
        fee = m.Fee.objects.select_for_update().get(pk=pk)
        amt = min(int(request.data.get("amount") or 0), fee.total - fee.paid)
        if amt <= 0: raise drf.ValidationError({"detail": "Enter a valid amount (or this fee is already fully paid)."})
        mode = request.data.get("mode") or fee.mode
        m.Payment.objects.create(fee=fee, amount=amt, mode=mode)
        fee.paid += amt; fee.mode = mode; fee.last_payment_on = date.today(); fee.save()
        return Response(FeeS(fee).data)


class ClosureVS(ScopedVS):
    queryset = m.TopicClosure.objects.all(); serializer_class = ClosureS; screen = "syllabus"; lookup = True; scope_key = "closures"; read_screens = (); perm_actions = {"sync": "add"}

    def perform_create(self, ser):
        self._check(ser); ser.save(closed_by=self.request.user)

    @action(detail=False, methods=["post"])
    def sync(self, request):
        """End-of-class closure: topic_ids = everything covered on `date`. Topics ticked are closed on that date; topics that were
        closed on that same date but are no longer ticked are re-opened. Topics closed on other days are left alone."""
        d = request.data; batch = m.Batch.objects.filter(pk=d.get("batch_id")).first(); day = d.get("date"); ids = [int(x) for x in d.get("topic_ids", [])]
        if not batch or not day: raise drf.ValidationError({"detail": "batch_id and date are required"})
        if role_kind(request.user) == "trainer" and batch.staff_id != linked_of(request.user): raise PermissionDenied("You can only close topics for your own batches.")
        with transaction.atomic():
            m.TopicClosure.objects.filter(batch=batch, date=day).exclude(topic_id__in=ids).delete()
            have = set(m.TopicClosure.objects.filter(batch=batch, topic_id__in=ids).values_list("topic_id", flat=True))
            new = [m.TopicClosure(batch=batch, topic=t, date=day, closed_by=request.user) for t in m.Topic.objects.filter(course_id=batch.course_id, id__in=ids) if t.id not in have]
            m.TopicClosure.objects.bulk_create(new)
        return Response({"closed_on_date": m.TopicClosure.objects.filter(batch=batch, date=day).count(), "total_closed": m.TopicClosure.objects.filter(batch=batch).count()})


class NoteVS(ScopedVS):
    queryset = m.ClassNote.objects.all(); serializer_class = NoteS; screen = "notes"; lookup = True; scope_key = "notes"; read_screens = (); perm_actions = {"upsert": "add"}

    def perform_create(self, ser):
        self._check(ser); ser.save(posted_by=self.request.user)

    @action(detail=False, methods=["post"])
    def upsert(self, request):
        """Post (or update) the day's notes for a batch - one note per batch per day."""
        d = request.data; batch = m.Batch.objects.filter(pk=d.get("batch_id")).first()
        if not batch or not d.get("date"): raise drf.ValidationError({"detail": "batch_id and date are required"})
        if role_kind(request.user) == "trainer" and batch.staff_id != linked_of(request.user): raise PermissionDenied("You can only post notes for your own batches.")
        note, _ = m.ClassNote.objects.update_or_create(batch=batch, date=d["date"], defaults={"content": d.get("content", ""), "homework": d.get("homework", ""), "posted_by": request.user})
        return Response(NoteS(note).data)


DAYS = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


def parse_days(text):
    """'Mon,Wed,Fri' | 'Mon-Fri' -> {0, 2, 4}"""
    out = set()
    for part in re.split(r"[,/ ]+", (text or "").lower().strip()):
        if "-" in part:
            a, _, b = part.partition("-"); a, b = DAYS.get(a[:3]), DAYS.get(b[:3])
            if a is not None and b is not None: out |= {(a + i) % 7 for i in range(((b - a) % 7) + 1)}
        elif part[:3] in DAYS: out.add(DAYS[part[:3]])
    return out


class LiveClasses(APIView):
    """Today's classes for the logged-in person, with the join window computed on the server (15 minutes before start).
    Students get their batches, trainers their own, admin all. No screen key: any signed-in login may call it."""

    def get(self, request):
        now = timezone.localtime(); today = now.date(); out = []
        for b in scoped(m.Batch.objects.filter(status="Active").select_related("course", "staff"), request.user, "batches"):
            if b.start_date > today or (b.end_date and b.end_date < today): continue
            sess = [x for x in b.sessions.filter(date=today)]
            if sess: items = [(x.title, x.start_time or b.start_time, x.end_time or b.end_time, x.link or b.meet_link) for x in sess if x.status != "Cancelled"]
            elif today.weekday() in parse_days(b.days) and b.start_time: items = [(b.course.name, b.start_time, b.end_time, b.meet_link)]
            else: items = []
            marked = m.Attendance.objects.filter(batch=b, date=today).exists(); closed = m.TopicClosure.objects.filter(batch=b, date=today).count()
            for title, st, en, link in items:
                if not st: continue
                start = timezone.make_aware(datetime.combine(today, st)); end = timezone.make_aware(datetime.combine(today, en)) if en else start + timedelta(hours=1)
                state = "upcoming" if now < start - timedelta(minutes=15) else "joinable" if now < start else "live" if now <= end else "ended"
                out.append({"batch_id": b.id, "batch_name": b.name, "course_name": b.course.name, "instructor": b.staff.name if b.staff else "", "title": title, "mode": b.mode,
                            "date": str(today), "start_time": st.strftime("%H:%M"), "end_time": end.strftime("%H:%M"), "link": link if b.mode == "Online" else "", "room": b.room if b.mode != "Online" else "",
                            "state": state, "minutes_to_start": int((start - now).total_seconds() // 60), "attendance_marked": marked, "topics_closed_today": closed})
        return Response(sorted(out, key=lambda x: x["start_time"]))
