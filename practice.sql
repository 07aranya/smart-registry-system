--inner join only returns matching records

SELECT s.StudentID, s.Name, s.Marks
FROM STUDENT s
INNER JOIN RESULT r
ON s.StudentID = r.StudentID;


--theta join combines records satisfying a condition

--equi join uses equality to match records
SELECT *
FROM STUDENT s
JOIN RESULT r
ON s.StudentID = r.StudentID;


--natural join matches columns with same names
SELECT *
FROM STUDENT
NATURAL JOIN RESULT;
