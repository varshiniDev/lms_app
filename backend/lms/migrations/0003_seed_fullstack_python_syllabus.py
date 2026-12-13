from django.db import migrations

COURSE = {"name": "Full Stack Python with React", "code": "FSPR", "weeks": 24, "fee": 0, "level": "Intermediate", "status": "Active",
          "description": "Python, SQL, HTML/CSS, JavaScript, React, Django, Flask, full stack integration, deployment and interview preparation."}

SYLLABUS = [
    ("Programming Fundamentals", ["Introduction to Programming & Python", "Python Installation and IDE Setup", "Variables and Data Types", "Operators", "Conditional Statements", "Loops",
        "Strings and String Methods", "Lists, Tuples, Sets and Dictionaries", "Functions and Lambda", "Modules and Packages", "Exception Handling", "File Handling"]),
    ("Object Oriented Programming", ["Introduction to OOP Concepts", "Classes and Objects", "Constructors and Destructors", "Instance, Class and Static Methods", "Encapsulation and Access Modifiers",
        "Inheritance and Types of Inheritance", "Polymorphism and Method Overriding", "Abstraction and Abstract Classes", "Magic (Dunder) Methods and Operator Overloading", "OOP Mini Project"]),
    ("Advanced Python", ["Iterators and Generators", "Decorators", "Closures and Scope (LEGB)", "Context Managers", "Regular Expressions", "Date and Time Handling", "Working with JSON and CSV",
        "Multithreading and Multiprocessing", "Virtual Environments and pip", "Testing with unittest and pytest"]),
    ("Database \u2013 SQL", ["Introduction to Databases and RDBMS", "Installing MySQL and Workbench", "DDL Commands - CREATE, ALTER, DROP", "DML Commands - INSERT, UPDATE, DELETE", "SELECT, WHERE and Filtering",
        "Sorting, LIMIT and DISTINCT", "Aggregate Functions and GROUP BY", "Constraints and Keys", "Joins", "Subqueries", "Views and Indexes", "Normalization and Database Design",
        "Python Database Connectivity (MySQL/SQLite)"]),
    ("Frontend \u2013 HTML & CSS", ["Introduction to Web and HTML5 Structure", "Text, Links, Images and Lists", "Tables and Forms", "Semantic HTML and Accessibility", "CSS Basics and Selectors",
        "Box Model, Colors and Typography", "Display, Position and Float", "Flexbox", "CSS Grid", "Responsive Design and Media Queries", "CSS Transitions, Animations and Variables",
        "Bootstrap / Tailwind Basics and Mini Project"]),
    ("JavaScript", ["Introduction to JavaScript and Setup", "Variables, Data Types and Operators", "Conditional Statements and Loops", "Functions and Arrow Functions", "Arrays and Array Methods",
        "Objects and Destructuring", "DOM Manipulation", "Events and Event Handling", "ES6+ Features", "Asynchronous JS - Callbacks and Promises", "Async/Await and Fetch API",
        "Local Storage and Browser APIs", "JavaScript Mini Project"]),
    ("React JS", ["Introduction to React and Tooling (Vite)", "JSX and Components", "Props", "State and useState", "Handling Events and Forms", "Conditional Rendering and Lists",
        "useEffect and Lifecycle", "Fetching Data from APIs", "React Router", "useRef, useMemo and useCallback", "Context API", "Custom Hooks", "Redux Toolkit Basics",
        "Axios and JWT Authentication", "Tailwind CSS / UI Libraries with React", "Forms and Validation", "Performance Optimization and Code Splitting", "React Mini Project"]),
    ("Python Backend \u2013 Django", ["Introduction to Django and MVT", "Project and App Setup", "URLs and Views", "Templates and Template Language", "Static and Media Files", "Models and ORM",
        "Migrations", "Django Admin", "Forms and ModelForms", "CRUD Operations", "Authentication and Authorization", "Class-Based Views",
        "Relationships - One-to-One, One-to-Many, Many-to-Many", "QuerySets and Query Optimization", "Middleware and Signals", "Django REST Framework Basics",
        "Serializers and ViewSets", "JWT Authentication", "Permissions and Pagination", "CORS, Settings and Environment Variables", "Django Project"]),
    ("Python Backend \u2013 Flask", ["Introduction to Flask", "Routing and Request Handling", "Templates with Jinja2", "Forms and Validation", "Flask-SQLAlchemy", "Flask-Migrate",
        "Building REST APIs", "Authentication in Flask", "Blueprints and Project Structure", "Flask Mini Project"]),
    ("Full Stack Integration", ["Full Stack Architecture Overview", "Designing REST APIs for a React Frontend", "Connecting React with Django REST API", "Token Authentication Flow End to End",
        "Role-Based Access Control", "File Uploads and Media Handling", "Pagination, Search and Filtering", "State Management for Large Apps", "Error Handling and Notifications",
        "Email and Background Tasks", "Payment Gateway / Third-Party API Integration", "Integration Project"]),
    ("Git and Deployment", ["Version Control with Git", "GitHub and Collaboration", "Branching, Merging and Pull Requests", "Linux Command Line Basics", "Environment Variables and Configuration",
        "Deploying Django on Render", "Deploying React on Netlify / Vercel / Render", "Managing Databases in Production (MySQL/PostgreSQL)", "Docker Basics",
        "CI/CD Basics with GitHub Actions", "Domains, HTTPS and Monitoring"]),
    ("Final Projects and Interview Preparation", ["Project Planning and Requirement Analysis", "Database and API Design for the Project", "Backend Development - Sprint 1", "Backend Development - Sprint 2",
        "Frontend Development - Sprint 1", "Frontend Development - Sprint 2", "Integration and Testing", "Deployment and Documentation", "Project Presentation",
        "Data Structures and Algorithms for Interviews", "Python and SQL Interview Questions", "React and Django Interview Questions", "Resume, GitHub and LinkedIn Profile Building",
        "Mock Interviews and Placement Readiness"]),
]


def seed(apps, schema_editor):
    Course, Topic = apps.get_model("lms", "Course"), apps.get_model("lms", "Topic")
    course, _ = Course.objects.get_or_create(code=COURSE["code"], defaults=COURSE)
    if Topic.objects.filter(course=course).exists():  # never overwrite a syllabus that was already edited
        return
    for i, (module, topics) in enumerate(SYLLABUS):
        parent = Topic.objects.create(course=course, parent=None, position=i, title=module)
        Topic.objects.bulk_create([Topic(course=course, parent=parent, position=j, title=t) for j, t in enumerate(topics)])


class Migration(migrations.Migration):
    dependencies = [("lms", "0002_alter_topic_options_batch_meet_link_batch_room_and_more")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
